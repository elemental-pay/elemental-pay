import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createMerchantServer } from '../server/server.mjs';
import { placeSource } from '../server/places.mjs';
import { tipPolicies } from '../server/tips.mjs';
import { paymentConfig } from '../server/checkout.mjs';
import { storeCheckout } from '../till/store-checkout.mjs';

async function serve(t, options = {}) {
  const server = createMerchantServer({ source: placeSource(), database: ':memory:', ...options });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port;
  const close = async () => {
    if (!server.listening) return;
    await new Promise(resolve => server.close(resolve));
  };
  t.after(close);
  async function call(path, input, headers = {}) {
    const response = await fetch(base + '/demo' + path, input ?
      { method:'POST', headers:{'Content-Type':'application/json', ...headers}, body: JSON.stringify(input) } : {headers});
    return { status:response.status, type:response.headers.get('content-type'), body:await response.json() };
  }
  return { call, close, base };
}
test('directory, café and retail catalogs, waiter copy and preview', async t => {
  const token = randomUUID();
  const { call } = await serve(t,{ merchantToken: token });
  assert.equal((await call('/v1/places?q=tbilisi&category=shop')).body[0].id, 'sample-shop');
  assert.equal((await call('/v1/places/sample-restaurant/catalog')).status,404);
  const shop = await call('/v1/places/sample-shop/catalog');
  assert.equal(shop.type,'application/ld+json');
  assert.equal(shop.body.hasOfferCatalog.itemListElement[0].itemListElement[0].itemOffered.identifier,'notebook');
  const base = '/v1/places/sample-cafe/';
  const { version } = (await call(base+'storefront')).body;
  const input = { version, table:'Deck 4', items:[{id:'espresso',quantity:1},{id:'flat-white',quantity:2}] };
  const quote = (await call(base+'selection',input)).body;
  assert.deepEqual([quote.amount,quote.currency,quote.table,quote.lines.length],['11.25','USD','Deck 4',2]);
  const key = randomUUID(), headers = { 'Idempotency-Key':key };
  assert.equal((await call('/v1/checkout',null,{Authorization:'Bearer '+key})).status,404);
  const first = (await call(base+'checkout',input,headers)).body;
  assert.equal(first.state,'preview');
  assert.deepEqual(first.quote,quote);
  const request = first.paymentRequest;
  assert.match(request.address, /^utest1[a-z0-9]+$/);
  assert.equal(request.amount, '0.1125');
  assert.equal(request.rate, 100);
  assert.equal(request.uri, 'zcash:' + request.address + '?amount=0.1125');
  const recovered = await call('/v1/checkout', null, {Authorization:'Bearer '+key});
  assert.deepEqual(recovered.body.paymentRequest, request);
  const orderPath = '/v1/merchant/orders/' + first.orderID;
  assert.equal((await call(orderPath,null,{Authorization:'Bearer '+key})).status,401);
  const order = (await call(orderPath,null,{Authorization:'Bearer '+token})).body;
  assert.deepEqual(order.quote,quote);
  assert.equal(order.checkoutURL,undefined);
  assert.equal((await call(base+'checkout',input,headers)).body.orderID,first.orderID);
  assert.equal((await call(base+'checkout',{...input,table:'A'},headers)).status,409);
  assert.equal((await call('/v1/checkout')).status,401);
  assert.equal((await call(base+'selection',{...input,version:'0'.repeat(64)})).status,409);
  assert.equal((await call(base+'selection',{...input,amount:'0.01'})).status,400);
  assert.equal((await call(base+'selection',{...input,items:[{id:'iced-tea',quantity:1}]})).status,422);
  assert.equal((await call(base+'selection',{...input,items:[{id:'espresso',quantity:999},{id:'espresso',quantity:1}]})).status,422);
});
test('public Atlas discovery gates catalog access and checkout eligibility', async t => {
  let listed = true;
  const doc = JSON.parse(readFileSync(new URL('../fixtures/menu.jsonld',import.meta.url)));
  const spot = {id:'atlas-demo-branch',category:'cafe',name:'Café',city:'London',source:'Atlas merchant',geometry:{type:'Point',coordinates:[0,51]},merchant:{menu:{}}};
  const calls = [];
  const source = placeSource('https://atlas.example',async url => {
    calls.push(url.pathname + url.search);
    return Response.json(url.pathname === '/api/spots' ? (listed ? [spot] : []) : doc);
  });
  const {call} = await serve(t,{source});
  const base = '/v1/places/'+spot.id;
  assert.equal((await call(base)).body.checkout,'disabled');
  const catalog = await call(base+'/catalog');
  assert.match(catalog.body.hasMenu['@id'],/^https:\/\/atlas\.example/);
  assert.equal(calls.at(-1), '/spots/'+spot.id+'/menu/data?format=jsonld');
  listed = false;
  assert.equal((await call(base+'/catalog')).status,404);
  assert.equal(calls.at(-1), '/api/spots');
});
test('one invoice through ambiguous creation, simultaneous retries, restart and provider settlement', async t => {
  const folder = mkdtempSync(join(tmpdir(),'merchant-test-'));
  t.after(() => rmSync(folder,{recursive:true,force:true}));
  const database = join(folder,'orders.sqlite');
  const fixtures = placeSource();
  const place = {...await fixtures.find('sample-cafe'),demo:false,publishedBranch:true};
  let published = true;
  const source = {...fixtures, find:async id => {
    if (id !== place.id || !published) throw Error('Unavailable');
    return place;
  }};
  let invoice, creates = 0, visible = false;
  const gateway = storeCheckout({ server:'https://pay.example',storeID:'merchant',apiKey:'test-only',fetchImpl:async (url,opts) => {
    if (opts.method === 'POST') {
      creates++;
      invoice = {...JSON.parse(opts.body), id:'INV1',storeId:'merchant',checkoutLink:'https://pay.example/i/INV1',status:'New',
        archived:false,expirationTime:Math.floor(Date.now()/1000)+3600,additionalStatus:'None'};
      throw Error('Response lost after invoice creation.');
    }
    assert.equal(new URL(url).searchParams.get('orderId'),invoice.metadata.orderId);
    return Response.json(visible ? [invoice] : []);
  }});
  const options={source,database,payment:{mode:'btcpay',place:place.id,scope:'test-store',gateway}};
  const s1=await serve(t,options);
  const base='/v1/places/sample-cafe/';
  const input={ version:(await s1.call(base+'storefront')).body.version,tipMinor:110,items:[{id:'espresso',quantity:2}] };
  const key=randomUUID(), headers={'Idempotency-Key':key};
  const results=await Promise.all([s1.call(base+'checkout',input,headers),s1.call(base+'checkout',input,headers)]);
  assert.deepEqual(results.map(r=>r.status).sort(),[202,502]);
  assert.equal(invoice.amount,'6.60');
  assert.equal(invoice.metadata.posData,'Online');
  await s1.close();
  const s2=await serve(t,options);
  visible=true;
  for (const status of ['closed','temporarily_closed']) {
    place.operatingStatus=status;
    assert.equal((await s2.call(base+'checkout',input,{'Idempotency-Key':randomUUID()})).status,403);
    assert.equal((await s2.call(base+'checkout',input,headers)).body.checkoutURL,'https://pay.example/i/INV1');
  }
  published=false;
  const active = (await s2.call(base+'checkout',input,headers)).body;
  assert.equal(active.checkoutURL,'https://pay.example/i/INV1');
  assert.equal(active.paymentRequest,undefined);
  invoice.status='Processing';
  const read=()=>s2.call('/v1/checkout',null,{Authorization:'Bearer '+key});
  assert.equal((await read()).body.state,'Processing');
  invoice.status='Settled';
  const settled=(await read()).body;
  assert.equal(settled.state,'Settled');
  assert.equal(settled.checkoutURL,null);
  assert.equal(settled.quote.amount,'6.60');
  invoice.amount='0.01';
  assert.equal((await read()).status,502);
  assert.equal(creates,1);
});
test('partial payment configuration and public HTTP Atlas origins fail closed', () => {
  assert.throws(()=>paymentConfig({BTCPAY_API_KEY:'test'},'fixtures'));
  assert.throws(()=>placeSource('http://atlas.example'));
});


test('Quick Service cash and external-terminal receipts are scoped, durable and retry-safe', async t => {
  const folder = mkdtempSync(join(tmpdir(),'counter-test-'));
  t.after(() => rmSync(folder,{recursive:true,force:true}));
  const token = randomUUID();
  const source = {...placeSource(), origin:'https://merchant.example'};
  const options = {database:join(folder,'orders.sqlite'),source,register:{origin:source.origin,place:'sample-cafe',token}};
  const s1=await serve(t,options);
  const base='/v1/places/sample-cafe/', path=base+'counter-sales';
  const {version}=(await s1.call(base+'storefront')).body;
  const selection={version,items:[{id:'espresso',quantity:2}]};
  const sale={selection,tender:{kind:'cash',receivedMinor:1000}};
  const headers={'Idempotency-Key':randomUUID(),Authorization:'Bearer '+token};
  assert.equal((await s1.call(path,sale,{'Idempotency-Key':randomUUID()})).status,401);
  assert.equal((await s1.call('/v1/places/sample-shop/counter-sales',sale,headers)).status,403);
  assert.equal((await s1.call(path,{...sale,selection:{...selection,table:'4'}},headers)).status,400);
  assert.equal((await s1.call(path,{...sale,tender:{kind:'cash',receivedMinor:549}},headers)).status,422);
  const [a,b]=await Promise.all([s1.call(path,sale,headers),s1.call(path,sale,headers)]);
  assert.equal(a.status,200);assert.deepEqual(a.body,b.body);
  assert.deepEqual([a.body.state,a.body.quote.totalMinor,a.body.receivedMinor,a.body.changeMinor],['completed',550,1000,450]);
  assert.equal(a.body.quote.table,null);
  const receiptURL=path+'/'+a.body.receiptID;
  assert.equal((await s1.call(receiptURL)).status,401);
  await s1.close();
  const s2=await serve(t,options);
  assert.deepEqual((await s2.call(receiptURL,null,headers)).body,a.body);
  assert.deepEqual((await s2.call(path,sale,headers)).body,a.body);
  assert.equal((await s2.call(path,{...sale,tender:{kind:'cash',receivedMinor:600}},headers)).status,409);
  const card={selection,tender:{kind:'external_card',receivedMinor:550,reference:'terminal-42'}};
  const next={...headers,'Idempotency-Key':randomUUID()};
  assert.equal((await s2.call(path,{...card,tender:{...card.tender,receivedMinor:600}},next)).status,422);
  const recorded=await s2.call(path,card,next);
  assert.equal(recorded.body.terminalReference,'terminal-42');assert.equal(recorded.body.changeMinor,0);
  assert.equal((await s2.call(path,card,{...headers,'Idempotency-Key':randomUUID()})).status,409);
});

test('regional suggestions, explicit tips and replay across all tenders',async t=>{
  const policies=tipPolicies('{"sample-cafe":{"region":"US"},"bar":{"region":"DE","percentages":[7]},"bistro":{"region":"FR"}}');
  assert.deepEqual(policies('bar'),[7]);
  assert.deepEqual(policies('bistro'),[]);
  assert.deepEqual(policies('unknown'),[]);
  assert.throws(()=>tipPolicies('{"bar":{"region":"US","percentages":[10,10]}}'));
  const {call}=await serve(t,{tipSuggestions:policies});
  const base='/v1/places/sample-cafe/';
  const {version,tipPercentages}= (await call(base+'storefront')).body;
  assert.deepEqual(tipPercentages,[15,18,20]);
  const selection={version,items:[{id:'espresso',quantity:2}],tipMinor:110};
  for(const invalid of [null,-1,0.5,'100']) assert.equal((await call(base+'selection',{...selection,tipMinor:invalid})).status,400);
  assert.equal((await call(base+'selection',{...selection,tipMinor:9999999999})).status,422);
  for(const kind of ['cash','external_card','crypto']){
    const path=base+(kind==='crypto'?'checkout':'counter-sales');
    const tender=kind==='cash'?{kind,receivedMinor:1000}:{kind,receivedMinor:660,reference:'tipcard'};
    const body=s=>kind==='crypto'?s:{selection:s,tender};
    const headers={'Idempotency-Key':randomUUID()};
    const sale=await call(path,body(selection),headers);
    assert.equal(sale.status,200);
    const q=sale.body.quote;
    assert.deepEqual([q.subtotalMinor,q.tipMinor,q.totalMinor,q.amount],[550,110,660,'6.60']);
    if(kind==='cash') assert.equal(sale.body.changeMinor,340);
    assert.deepEqual((await call(path,body(selection),headers)).body,sale.body);
    assert.equal((await call(path,body({...selection,tipMinor:0}),headers)).status,409);
  }
});

test('the landing page, demo entry points and printed table links use their own routes', async t => {
  const { base } = await serve(t);
  const home = await fetch(base, { redirect: 'manual' });
  assert.equal(home.status, 200);
  assert.match(await home.text(), /href="\/demo"/);
  for (const entry of ['/demo', '/demo/']) {
    const response = await fetch(base + entry, { redirect: 'manual' });
    assert.equal(response.headers.get('location'), '/demo/register/sample-cafe');
  }
  for (const [path, title] of [
    ['/demo/register/sample-cafe', 'Point of sale'],
    ['/demo/places', 'Place map'],
    ['/demo/menus', 'Search menus'],
    ['/demo/spots/sample-cafe/menu?table=4', 'Menu QR sign'],
  ]) {
    const page = await fetch(base + path);
    assert.equal(page.status, 200);
    assert.ok((await page.text()).includes(title));
  }
  for (const name of ['RegisterItemLabel', 'StatusPill', 'PlaceFacts', 'MenuRow']) {
    const asset = await fetch(base + '/demo/loom/' + name + '.ir.json');
    assert.match(asset.headers.get('content-type'), /application\/json/);
    const contract = await asset.json();
    assert.equal(contract.name, name);
    assert.equal(contract.irVersion, 1);
  }
  const bookmark = await fetch(base + '/spots/sample-cafe/menu?table=4', { redirect: 'manual' });
  assert.equal(bookmark.headers.get('location'), '/demo/spots/sample-cafe/menu?table=4');
  const place = await (await fetch(base + '/demo/v1/places/sample-cafe')).json();
  assert.equal(place.menuURL, '/demo/spots/sample-cafe/menu');
  assert.equal(place.checkout, 'preview');
  assert.equal((await fetch(base + '/v1/places')).status, 404);
});
