import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';
import { Problem, placeID } from './places.mjs';

const hash = text => createHash('sha256').update(text).digest();
export function registerConfig(origin, env = process.env) {
  const place = env.REGISTER_PLACE_ID, token = env.REGISTER_TOKEN;
  if ((place || token) && (!placeID.test(place || '') || !token || token.length < 32)) {
    throw new Error('Set REGISTER_PLACE_ID and a REGISTER_TOKEN of at least 32 characters together.');
  }
  return { origin, place, token };
}
export function registerMode(config, id) {
  if (config.origin === 'fixtures') return 'demo';
  return config.place === id ? 'staff' : 'disabled';
}
export function authorizeRegister(config, id, authorization) {
  const mode = registerMode(config,id);
  if (mode === 'disabled') throw new Problem(403,'Register unavailable for this place.');
  if (mode === 'staff' && !timingSafeEqual(hash(authorization || ''),hash('Bearer ' + config.token))) {
    throw new Problem(401,'Enter the cashier credential for this register.');
  }
  return mode;
}

export function counterTender(input) {
  if (!input || !['cash','external_card'].includes(input.kind) ||
      !Number.isSafeInteger(input.receivedMinor) || input.receivedMinor < 0 || input.receivedMinor > 9_999_999_999 ||
      Object.keys(input).some(key => !['kind','receivedMinor','reference'].includes(key))) {
    throw new Problem(400,'Invalid tender type or received amount.');
  }
  if (input.kind === 'external_card') {
    if (typeof input.reference !== 'string' || !/^[a-zA-Z0-9._-]{1,80}$/.test(input.reference)) {
      throw new Problem(400,'Supply the approved terminal transaction reference.');
    }
    return { kind:input.kind, receivedMinor:input.receivedMinor, reference:input.reference };
  }
  if ('reference' in input) throw new Problem(400,'Cash does not take a terminal reference.');
  return { kind:input.kind, receivedMinor:input.receivedMinor };
}

export function registerLedger(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS counter_sales (
    scope TEXT NOT NULL, key_hash TEXT NOT NULL, signature TEXT NOT NULL, receipt_id TEXT NOT NULL UNIQUE,
    terminal_ref TEXT, receipt TEXT NOT NULL, PRIMARY KEY(scope,key_hash), UNIQUE(scope,terminal_ref)
  )`);
  const find = db.prepare('SELECT signature,receipt FROM counter_sales WHERE scope=? AND key_hash=?');
  const byID = db.prepare('SELECT receipt FROM counter_sales WHERE scope=? AND receipt_id=?');
  function read(scope,id) {
    const row=byID.get(scope,id);
    if (!row) throw new Problem(404,'Counter receipt unavailable.');
    return JSON.parse(row.receipt);
  }
  async function sell({scope, key, input, tender, placeID, mode}, price) {
    const keyHash=hash(key).toString('hex');
    const signature=JSON.stringify([input.version,input.items.map(i=>[i.id,i.quantity]),tender,...(input.tipMinor ? [input.tipMinor] : [])]);
    function replay(row) {
      if (row.signature !== signature) throw new Problem(409,'This sale key already belongs to another ticket or tender.');
      return JSON.parse(row.receipt);
    }
    const previous=find.get(scope,keyHash);
    if (previous) return replay(previous);
    const quote=await price();
    if (tender.receivedMinor < quote.totalMinor || (tender.kind === 'external_card' && tender.receivedMinor !== quote.totalMinor)) {
      throw new Problem(422,'Cash must cover the total. An approved card amount must match it exactly.');
    }
    const receipt={ receiptID:randomUUID(), placeID, createdAt:new Date().toISOString(), state:mode === 'demo' ? 'preview' : 'completed',
      tender:tender.kind, receivedMinor:tender.receivedMinor, changeMinor:tender.receivedMinor-quote.totalMinor,
      terminalReference:tender.reference || null, quote };
    const insert=db.prepare('INSERT INTO counter_sales VALUES(?,?,?,?,?,?) ON CONFLICT DO NOTHING')
      .run(scope,keyHash,signature,receipt.receiptID,tender.reference || null,JSON.stringify(receipt));
    if (insert.changes) return receipt;
    const repeated=find.get(scope,keyHash);
    if (repeated) return replay(repeated);
    throw new Problem(409,'This terminal transaction has already been recorded. Check the original receipt.');
  }
  return { read, sell };
}

