import { createHash, timingSafeEqual } from 'node:crypto';
import { createServer } from 'node:http';
import { mkdirSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, resolve } from 'node:path';
import { placeSource, placeID, Problem } from './places.mjs';
import { openMenuSource } from './openmenu.mjs';
import { menuVocabulary, searchMenuItems, parseMenuFilters } from './menu-index.mjs';
import { authorizeRegister, registerConfig, registerMode, counterTender } from './register.mjs';
import { ledger, modeFor, paymentConfig } from './checkout.mjs';
import { priceCatalogOrder } from '../till/catalog-order.mjs';

import {addTip, tipPolicies} from './tips.mjs';

const project = new URL('../', import.meta.url);
const publicDirectory = new URL('public/', project);
const demoDirectory = new URL('demo/', publicDirectory);
const landingFiles = new Map([
  ['/', 'index.html'],
  ['/theme.css', 'theme.css'],
  ['/layers.svg', 'layers.svg'],
  ['/preview.js', 'preview.js'],
  ['/landing.css', 'landing.css'],
  ['/cafe-counter.jpg', 'cafe-counter.jpg'],
]);
const types = { ttf: 'font/ttf', txt: 'text/plain; charset=utf-8', pdf: 'application/pdf', png: 'image/png', xml: 'application/xml', jsonld: 'application/ld+json', wasm: 'application/wasm', woff2: 'font/woff2', graphql: 'text/plain; charset=utf-8', svg: 'image/svg+xml', html: 'text/html; charset=utf-8', js: 'text/javascript', css: 'text/css', json: 'application/json', jpg: 'image/jpeg', yaml: 'application/yaml' };
const assets = new Set(['drawer.js', 'product-key.js', 'till-payment.js', 'vendor/IBMPlexMono-Regular.ttf', 'places.css', 'loom/components.js', 'loom/components.css',
  ...['RegisterItemLabel', 'StatusPill', 'PlaceFacts', 'MenuRow'].map(name => 'loom/' + name + '.ir.json'),
  'cafe-menu.jpg', 'places.html', 'menu.html', 'menu-search.html', 'menu-search.js', 'register.html', 'register.js', 'tips.js', 'register.css', 'app.css', 'places.js', 'menu.js', 'ui.js',
  ...['maplibre-gl.js', 'maplibre-worker.js', 'maplibre-gl.css', 'qrcode.js'].map(name => 'vendor/' + name)]);
const keyPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const hashPattern = /^[0-9a-f]{64}$/;
function guestKey(value) {
  if (!keyPattern.test(value || '')) throw new Problem(400, 'Supply a random UUID v4 checkout key.');
  return value.toLowerCase();
}

async function jsonBody(req) {
  if (req.headers['content-type']?.split(';')[0] !== 'application/json') throw new Problem(415, 'Use application/json.');
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 32768) throw new Problem(413, 'Selection exceeds 32 KiB.');
    chunks.push(chunk);
  }
  let input;
  try { input = JSON.parse(Buffer.concat(chunks).toString()); } catch { throw new Problem(400, 'Invalid JSON.'); }
  return input;
}

function selection(input) {
  if (!input || Object.keys(input).some(k => !['items', 'version', 'table', 'tipMinor'].includes(k)) ||
      typeof input.version !== 'string' || !hashPattern.test(input.version) || !Array.isArray(input.items) || !input.items.length || input.items.length > 100 ||
      input.items.some(i => !i || Object.keys(i).some(k => !['id','quantity'].includes(k)) ||
        typeof i.id !== 'string' || !/^[a-z0-9-]{1,100}$/.test(i.id) || !Number.isInteger(i.quantity) || i.quantity < 1 || i.quantity > 999) ||
      (input.tipMinor !== undefined && (!Number.isSafeInteger(input.tipMinor) || input.tipMinor < 0 || input.tipMinor > 9_999_999_999)) ||
      (input.table !== undefined && (typeof input.table !== 'string' || !/^[a-zA-Z0-9 -]{1,32}$/.test(input.table)))) {
    throw new Problem(400, 'Invalid catalog version, table label or item selection.');
  }
  return { version: input.version, items: input.items, tipMinor: input.tipMinor ?? 0, table: input.table?.trim() || null };
}

export function createMerchantServer({ source = placeSource(),
  register = registerConfig(source.origin, {}), payment = paymentConfig({}, source.origin), database = fileURLToPath(new URL('.local/orders.sqlite', project)),
  tipSuggestions = tipPolicies(process.env.TIP_POLICIES ?? (source.origin === 'fixtures'
    ? '{"sample-cafe":{"region":"GE","percentages":[15,18,20]}}' : '{}')), mapStyle = process.env.MAP_STYLE_URL || null, merchantToken } = {}) {
  if (merchantToken && merchantToken.length < 32) throw new Error('MERCHANT_READ_TOKEN needs at least 32 characters.');
  const tokenHash = value => createHash('sha256').update(value).digest();
  if (database !== ':memory:') mkdirSync(dirname(database), { recursive: true, mode: 0o700 });
  const orders = ledger(database, payment);
  function describe(place) { return { ...place, menuURL: place.menuURL && '/demo' + place.menuURL, checkout: modeFor(payment, place), registerMode: place.menuURL ? registerMode(register,place.id) : 'disabled' }; }

  const server = createServer(async (req, res) => {
    function send(status, data, type = 'application/json') {
      res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'strict-origin-when-cross-origin' });
      res.end(data);
    }
    const json = (value, status = 200, type) => send(status, JSON.stringify(value), type);
    try {
      const url = new URL(req.url, 'http://localhost');
      const pathname = url.pathname;
      if (req.method === 'GET') {
        const file = landingFiles.get(pathname);
        if (file) return send(200, await readFile(new URL(file, publicDirectory)), types[file.split('.').pop()]);
        if (pathname === '/docs' || pathname === '/docs.txt' || pathname.startsWith('/docs/') ||
            pathname.startsWith('/_next/static/') || pathname.startsWith('/_pagefind/')) {
          const docsPath = pathname.replace(/\/$/, '');
          if (!/^\/[a-zA-Z0-9._/-]+$/.test(docsPath) || docsPath.split('/').includes('..')) {
            throw new Problem(404, 'Document unavailable.');
          }
          const fileName = /\.[^/]+$/.test(docsPath) ? docsPath : docsPath + '.html';
          const extension = fileName.split('.').pop();
          try {
            const data = await readFile(new URL('docs/out' + fileName, project));
            return send(200, data, types[extension] || 'application/octet-stream');
          } catch (error) {
            if (['ENOENT', 'ENOTDIR', 'EISDIR'].includes(error.code)) throw new Problem(404, 'Document unavailable.');
            throw error;
          }
        }
        // Printed table QRs and saved register links predate the demo mount.
        if (/^\/(?:register(?:\/[a-z0-9-]+)?|places|menus|spots\/[a-z0-9-]+(?:\/menu)?)$/.test(pathname)) {
          res.writeHead(308, { Location: '/demo' + pathname + url.search });
          return res.end();
        }
      }
      if (pathname !== '/demo' && !pathname.startsWith('/demo/')) throw new Problem(404, 'Resource unavailable.');
      const path = pathname.slice('/demo'.length) || '/';
      const parts = path.slice(1).split('/');
      if (req.method === 'GET') {
        if (path === '/') {
          res.writeHead(302, { Location: source.origin === 'fixtures' ? '/demo/register/sample-cafe' : '/demo/register', 'Cache-Control': 'no-store' });
          return res.end();
        }
        if (path === '/config.json') return json({ fixtures: source.origin === 'fixtures', sourceLabel: source.label, mapStyle });
        if (path === '/openapi.yaml') return send(200, await readFile(new URL('spec/openapi.yaml', project)), types.yaml);
        if (parts.length === 4 && path.startsWith('/v1/merchant/orders/')) {
          if (!merchantToken || !timingSafeEqual(tokenHash(req.headers.authorization || ''), tokenHash('Bearer ' + merchantToken))) {
            throw new Problem(401, 'Merchant read credential required.');
          }
          return json(await orders.merchantOrder(parts[3]));
        }
        if (path === '/v1/checkout') {
          if (!req.headers.authorization?.startsWith('Bearer ')) throw new Problem(401, 'Checkout key required.');
          const data = await orders.read(guestKey(req.headers.authorization.slice(7)));
          return json(data, data.state === 'pending' ? 202 : 200);
        }
        if (path === '/v1/menu-vocabulary' || path === '/v1/menu-items') {
          try {
            if (path === '/v1/menu-vocabulary') return json(menuVocabulary(url.searchParams.get('locale') ?? 'en'));
            return json(await searchMenuItems(source,parseMenuFilters(url.searchParams)));
          } catch (error) {
            if (error instanceof RangeError) throw new Problem(400,error.message);
            throw error;
          }
        }
        if (path === '/v1/places') {
          const query = (url.searchParams.get('q') || '').trim().toLowerCase();
          const category = url.searchParams.get('category');
          const list = (await source.places()).filter(p => (!category || p.category === category) &&
            [p.name, p.city, p.address].some(v => v.toLowerCase().includes(query))).map(describe);
          return json(list);
        }
        if (parts[0] === 'v1' && parts[1] === 'places' && placeID.test(parts[2] || '') && parts.length <= 4) {
          const place = await source.find(parts[2]);
          if (parts.length === 3) return json(describe(place));
          if (['catalog','storefront'].includes(parts[3])) {
            const { doc, storefront, version } = await source.catalog(place);
            if (parts[3] === 'catalog') return json(doc, 200, 'application/ld+json');
            return json({ ...storefront, version, tipPercentages: tipSuggestions(place.id) });
          }
        }
        if (parts.length === 5 && parts[0] === 'v1' && parts[1] === 'places' && placeID.test(parts[2]) && parts[3] === 'counter-sales') {
          authorizeRegister(register, parts[2], req.headers.authorization);
          const scope = JSON.stringify([source.origin, parts[2]]);
          return json(orders.counter.read(scope,parts[4]));
        }
        if (path === '/register' || (parts[0] === 'register' && parts.length === 2 && placeID.test(parts[1]))) {
          return send(200, await readFile(new URL('register.html', demoDirectory)), types.html);
        }
        const menuPage = parts[0] === 'spots' && placeID.test(parts[1] || '') &&
          (parts.length === 2 || (parts.length === 3 && parts[2] === 'menu'));
        const asset = path === '/menus' ? 'menu-search.html' : path === '/places' ? 'places.html' : menuPage ? 'menu.html' : path.slice(1);
        if (assets.has(asset)) return send(200, await readFile(new URL(asset, demoDirectory)), types[asset.split('.').pop()]);
      }
      if (req.method === 'POST' && parts.length === 4 && parts[0] === 'v1' && parts[1] === 'places' &&
          placeID.test(parts[2]) && ['selection','checkout','counter-sales'].includes(parts[3])) {
        const counter = parts[3] === 'counter-sales';
        const mode = counter && authorizeRegister(register,parts[2],req.headers.authorization);
        const body = await jsonBody(req);
        if (counter && (!body || Object.keys(body).some(k => !['selection','tender'].includes(k)))) throw new Problem(400,'Expected selection and tender.');
        const input = selection(counter ? body.selection : body);
        if (counter && input.table !== null) throw new Problem(400,'A counter sale has no table.');

        const checkout = parts[3] === 'checkout';
        async function price() {
          const place = await source.find(parts[2]);
          if (checkout && modeFor(payment, place) === 'disabled') throw new Problem(403, 'Checkout is unavailable at this place.');
          const { doc, priceDoc, version } = await source.catalog(place);
          if (input.version !== version) throw new Problem(409, 'Catalog changed. Reload the menu and review prices.');
          let quote;
          try { quote = priceCatalogOrder(priceDoc ?? doc, input.items); } catch (e) { throw new Problem(422, e.message); }
          if (checkout && quote.totalMinor === 0) throw new Problem(422, 'Use the waiter copy for a zero-total selection.');
          return { ...addTip(quote,input.tipMinor), placeName: place.name, table: input.table, version };
        }
        if (counter) {
          const params = { scope:JSON.stringify([source.origin,parts[2]]), key:guestKey(req.headers['idempotency-key']),
            input, placeID:parts[2], mode, tender:counterTender(body.tender) };
          return json(await orders.counter.sell(params,price));
        }
        if (!checkout) return json(await price());
        const data = await orders.start(guestKey(req.headers['idempotency-key']), parts[2], input, price);
        return json(data, data.state === 'pending' ? 202 : 200);
      }
      throw new Problem(404, 'Resource unavailable.');
    } catch (e) {
      json({ error: e instanceof Problem ? e.message : 'Service unavailable. For an existing checkout, check its status before retrying.' },
        e instanceof Problem ? e.status : 502);
    }
  });
  server.on('close', orders.close);
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const host = process.env.HOST || '127.0.0.1';
  const port = Number(process.env.PORT || 4320);
  const source = process.env.OPENMENU_PLACE_FILE ? await openMenuSource(process.env.OPENMENU_PLACE_FILE) : placeSource();
  createMerchantServer({ source }).listen(port, host, () => console.log('Elemental Pay listening at http://' + host + ':' + port));
}

