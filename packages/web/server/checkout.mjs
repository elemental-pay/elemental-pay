import { DatabaseSync } from 'node:sqlite';
import { createHash, randomUUID } from 'node:crypto';
import { storeCheckout } from '../till/store-checkout.mjs';
import { registerLedger } from './register.mjs';
import { Problem } from './places.mjs';

// Testnet Unified Address encoding fixture from zcash_address 0.13.0, src/encoding.rs.
const fixtureAddress = 'utest10c5kutapazdnf8ztl3pu43nkfsjx89fy3uuff8tsmxm6s86j37pe7uz94z5jhkl49pqe8yz75rlsaygexk6jpaxwx0esjr8wm5ut7d5s';
const fixtureRates = { USD: 100, EUR: 80 };

function fixtureRequest(quote) {
  const rate = fixtureRates[quote.currency];
  if (!rate) throw new Problem(422, 'No demo rate for this currency.');
  const zatoshis = BigInt(quote.totalMinor) * 1_000_000n / BigInt(rate);
  const fraction = String(zatoshis % 100_000_000n).padStart(8, '0').replace(/0+$/, '');
  const amount = String(zatoshis / 100_000_000n) + (fraction ? '.' + fraction : '');
  return { address: fixtureAddress, amount, rate, uri: 'zcash:' + fixtureAddress + '?amount=' + amount };
}

export function paymentConfig(env, origin) {
  const fields = ['BTCPAY_URL', 'BTCPAY_STORE_ID', 'BTCPAY_API_KEY', 'PAYMENT_PLACE_ID'];
  if (!fields.some(key => env[key])) return { scope: origin, mode: origin === 'fixtures' ? 'preview' : 'disabled' };
  if (fields.some(key => !env[key]) || origin === 'fixtures' || origin === 'openmenu') {
    throw new Error('Live checkout requires ATLAS_URL, PAYMENT_PLACE_ID and all three BTCPAY settings.');
  }
  return {
    mode: 'btcpay', place: env.PAYMENT_PLACE_ID,
    scope: JSON.stringify([origin, env.BTCPAY_URL, env.BTCPAY_STORE_ID, env.PAYMENT_PLACE_ID]),
    gateway: storeCheckout({ server: env.BTCPAY_URL, storeID: env.BTCPAY_STORE_ID, apiKey: env.BTCPAY_API_KEY }),
  };
}

export function modeFor(config, place) {
  if (!place.menuURL || ['closed','temporarily_closed'].includes(place.operatingStatus)) return 'disabled';
  if (config.mode === 'preview') return 'preview';
  return config.mode === 'btcpay' && config.place === place.id && place.publishedBranch && !place.demo ? 'btcpay' : 'disabled';
}

export function ledger(filename, config) {
  const db = new DatabaseSync(filename);
  db.exec(`PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS attempts (
      key_hash TEXT PRIMARY KEY, signature TEXT NOT NULL, scope TEXT NOT NULL,
      order_id TEXT NOT NULL UNIQUE, place_id TEXT NOT NULL, quote TEXT NOT NULL, invoice_id TEXT
    );`);
  function digest(key) { return createHash('sha256').update(key).digest('hex'); }
  function lookup(key) {
    return db.prepare('SELECT * FROM attempts WHERE key_hash=?').get(digest(key));
  }
  function checkScope(row) {
    if (row.scope !== config.scope) throw new Problem(409, 'The merchant connection changed. Contact the merchant.');
  }
  async function status(row) {
    checkScope(row);
    const quote = JSON.parse(row.quote);
    const base = { orderID: row.order_id, placeID: row.place_id, quote, checkoutURL: null };
    if (config.mode === 'preview') return { ...base, state: 'preview', paymentRequest: fixtureRequest(quote) };
    const request = { orderID: row.order_id, amount: quote.amount, currency: quote.currency };
    // Includes archived invoices. The SDK checks merchant, reference, exact amount and currency.
    const invoice = await config.gateway.recoverCheckout(request);
    if (!invoice) {
      if (row.invoice_id) throw new Error('Bound invoice missing.');
      return { ...base, state: 'pending' };
    }
    bind(row, invoice.invoiceID);
    return { ...base, state: invoice.archived ? 'Archived' : invoice.status, checkoutURL: invoice.checkoutURL };
  }
  function bind(row, id) {
    const result = db.prepare('UPDATE attempts SET invoice_id=? WHERE key_hash=? AND (invoice_id IS NULL OR invoice_id=?)')
      .run(id, row.key_hash, id);
    if (!result.changes) throw new Problem(409, 'Conflicting invoice. Contact the merchant.');
  }
  async function read(key) {
    const row = lookup(key);
    if (!row) throw new Problem(404, 'Checkout unavailable.');
    return status(row);
  }

  async function start(key, placeID, input, quoteForCheckout) {
    const signature = JSON.stringify([placeID, input.version, input.table, input.items.map(({id, quantity}) => [id, quantity]), ...(input.tipMinor ? [input.tipMinor] : [])]);
    function replay(row) {
      if (row.signature !== signature) throw new Problem(409, 'This checkout key belongs to another selection.');
      return status(row);
    }
    const previous = lookup(key);
    if (previous) return replay(previous);
    const quote = await quoteForCheckout();
    const orderID = randomUUID();
    // The UNIQUE constraint elects one creator across concurrent connections and survives restarts.
    const saved = db.prepare('INSERT INTO attempts(key_hash,signature,scope,order_id,place_id,quote) VALUES(?,?,?,?,?,?) ON CONFLICT(key_hash) DO NOTHING')
      .run(digest(key), signature, config.scope, orderID, placeID, JSON.stringify(quote));
    const row = lookup(key);
    if (!saved.changes) return replay(row);
    if (config.mode === 'btcpay') {
      const result = await config.gateway.createCheckout({ orderID, amount: quote.amount, currency: quote.currency });
      bind(row, result.invoiceID);
      row.invoice_id = result.invoiceID;
    }
    return status(row);
  }
  async function merchantOrder(id) {
    const row = db.prepare('SELECT * FROM attempts WHERE order_id=? AND scope=?').get(id, config.scope);
    if (!row) throw new Problem(404, 'Order unavailable.');
    const { orderID, placeID, quote, state } = await status(row);
    return { orderID, placeID, quote, state };
  }
  return { start, read, merchantOrder, counter: registerLedger(db), close: () => db.close() };
}

