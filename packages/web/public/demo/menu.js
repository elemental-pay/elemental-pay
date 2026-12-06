import { el, node, api, anchor } from './ui.js';

import { closePaymentRequest, showPaymentRequest } from './till-payment.js';
import {tipControl} from './tips.js';
let readTip = () => 0;
const itemTotal = () => [...picked.values()].reduce((sum,{item,quantity})=>sum+quantity*item.priceMinor,0);
const placeID = location.pathname.split('/')[3];
const base = '/v1/places/' + placeID;
const storage = 'merchant-checkout:' + placeID;
const picked = new Map();
let place, menu, accepted, attempt;
let generation = 0;
let busy = false;
let table = new URL(location.href).searchParams.get('table') || '';
const validTable = value => /^[A-Za-z0-9 -]{0,32}$/.test(value);
if (!validTable(table)) table = '';
const price = (minor, currency) => new Intl.NumberFormat(undefined, { style: 'currency', currency }).format(minor / 100);

function updateCart() {
  generation++;
  accepted = null;
  el('ticket').hidden = true;
  el('message').textContent = '';
  const list = [...picked.values()];
  const count = list.reduce((sum, { quantity }) => sum + quantity, 0);
  const subtotal = itemTotal();
  const tip = readTip(subtotal);
  const total = subtotal + (tip ?? 0);
  el('selection-link').hidden = !count || Boolean(attempt);
  el('selection-link').textContent = 'Your selection · ' + count;
  if (tip === null) el('message').textContent = 'Enter a tip with up to two decimal places.';
  const cart = el('cart');
  cart.replaceChildren();
  for (const {item, quantity} of list) {
    const row = node('div');
    row.className = 'line';
    row.append(node('span', quantity + ' × ' + item.name), node('span', price(quantity * item.priceMinor, menu.currency)));
    cart.append(row);
  }
  if (count) {
    const summary = node('div');
    summary.className = 'cart-sum';
    summary.append(node('span', 'Total'), node('strong', price(total, menu.currency)));
    cart.append(summary);
  } else cart.textContent = 'Choose items from the menu.';
  el('review').disabled = !count || tip === null || !validTable(el('table').value) || Boolean(attempt);
}
function ticket(quote) {
  const box = el('lines');
  box.replaceChildren(node('strong', quote.placeName + (quote.table ? ' · Table ' + quote.table : '')));
  for (const line of quote.lines) {
    const row = node('div'); row.className = 'line';
    row.append(node('span', line.quantity + ' × ' + line.name), node('span', price(line.priceMinor * line.quantity, quote.currency)));
    box.append(row);
  }
  if (quote.tipMinor) box.append(node('p','Voluntary tip · '+price(quote.tipMinor,quote.currency)));
  box.append(node('strong', 'Total · ' + price(quote.totalMinor, quote.currency)));
  el('ticket').hidden = false;
  el('pay').hidden = Boolean(attempt) || !place || place.checkout === 'disabled' || quote.totalMinor === 0;
  el('pay').textContent = place?.checkout === 'preview' ? 'Request payment' : 'Pay with crypto';
}
function post(body, key) {
  return { method: 'POST', headers: { 'Content-Type': 'application/json', ...(key && { 'Idempotency-Key': key }) }, body: JSON.stringify(body) };
}
el('review').onclick = async () => {
  const revision = generation;
  const input = { version: menu.version, items: [...picked.values()].map(({item, quantity}) => ({ id: item.id, quantity })),
    tipMinor: readTip(itemTotal()), ...(table && { table }) };
  try {
    const quote = await api(base + '/selection', post(input));
    if (revision !== generation || attempt) return;
    accepted = input;
    ticket(quote);
  } catch (e) { el('message').textContent = e.message; }
};
function lockCart() {
  el('selection-link').hidden = true;
  for (const input of document.querySelectorAll('.item input,.item button,#table,#review,#tips input')) input.disabled = true;
  el('pay').hidden = true;
  el('payment').hidden = false;
}
async function reconcile(create = false) {
  if (busy || !attempt) return;
  busy = true;
  lockCart();
  el('refresh').disabled = true;
  el('wallet').hidden = true;
  el('payment-state').textContent = 'Checking checkout…';
  try {
    let result;
    if (create) result = await api(base + '/checkout', post(attempt.input, attempt.key));
    else {
      try { result = await api('/v1/checkout', { headers: { Authorization: 'Bearer ' + attempt.key } }); }
      catch (e) {
        if (e.status !== 404) throw e;
        // Original request may never have reached the merchant. Reuse the saved key and body.
        result = await api(base + '/checkout', post(attempt.input, attempt.key));
      }
    }
    ticket(result.quote);
    const preview = result.state === 'preview';
    el('refresh').textContent = preview ? 'Show payment QR' : 'Check status';
    if (preview) {
      attempt.openedAt ??= Date.now();
      showPaymentRequest(el('guest-request'), result, { deadline: attempt.openedAt + 900_000, onClose: () => {
        closePaymentRequest(el('guest-request'));
        el('refresh').focus({ preventScroll: true });
      } });
    }
    el('payment-state').textContent = preview ? '' :
      'Order ' + result.orderID + ' · ' + result.state;
    if (result.checkoutURL) { el('wallet').href = result.checkoutURL; el('wallet').hidden = false; }
    el('again').hidden = !['preview','Settled','Expired','Invalid','Archived'].includes(result.state);
  } catch (e) {
    el('payment-state').textContent = e.message;
    // These validation failures precede invoice reservation for a new checkout.
    if ([400,403,404,422].includes(e.status) || (e.status === 409 && e.message.startsWith('Catalog changed'))) el('again').hidden = false;
  } finally { busy = false; el('refresh').disabled = false; }
}
el('pay').onclick = () => {
  if (!accepted || attempt) return;
  try {
    const current = { key: crypto.randomUUID(), input: accepted, openedAt: Date.now() };
    sessionStorage.setItem(storage, JSON.stringify(current));
    attempt = current;
    reconcile(true);
  } catch { el('message').textContent = 'Checkout needs HTTPS or localhost and browser session storage.'; }
};
el('refresh').onclick = () => reconcile();
el('again').onclick = () => { sessionStorage.removeItem(storage); location.reload(); };
function printView(kind) {
  document.querySelector('main').className = 'guest print-' + kind;
  window.print();
}
el('print').onclick = () => printView('ticket');
el('print-qr').onclick = () => printView('sign');
function makeSign() {
  const url = new URL(place.menuURL, location.origin);
  if (table) url.searchParams.set('table', table);
  el('target').textContent = url.href;
  el('target').href = url.href;
  el('qr').replaceChildren();
  new QRCode(el('qr'), { text: url.href, width: 192, height: 192, correctLevel: QRCode.CorrectLevel.M });
  el('sign-label').textContent = place.name + (table ? ' · Table ' + table : '');
}
function drawMenu() {
  document.title = place.name + ' · Guest menu';
  const normalize = text => text.trim().toLocaleLowerCase().normalize('NFC');
  const groups = [];
  for (const [index, group] of menu.sections.entries()) {
    const section = node('section'); section.className = 'section'; section.append(node('h2', group.name));
    const option = node('option', group.name);
    option.value = String(index);
    el('menu-section').append(option);
    const rows = [];
    for (const item of group.items) {
      const row = node('div'); row.className = 'item';
      const label = node('label', item.name);
      label.htmlFor = 'qty-' + item.id;
      if (item.description) label.append(node('small', item.description));
      if (item.allergens?.length) label.append(node('small', 'Declared allergens · '+item.allergens.join(', ')));
      label.append(node('small', price(item.priceMinor, menu.currency) + (item.available ? '' : ' · Unavailable')));
      const input = node('input'); input.type = 'number'; input.min = 0; input.max = 999; input.value = 0;
      input.id = label.htmlFor; input.disabled = !item.available;
      input.setAttribute('aria-label', item.name + ' quantity');
      input.oninput = () => {
        const quantity = Math.max(0, Math.min(999, Math.floor(Number(input.value) || 0)));
        if (input.value && Number(input.value) !== quantity) input.value = quantity;
        if (quantity) picked.set(item.id, { item, quantity }); else picked.delete(item.id);
        updateCart();
      };
      const stepper = node('div');
      stepper.className = 'menu-stepper';
      for (const [delta, symbol, verb] of [[-1, '−', 'Decrease'], [1, '+', 'Increase']]) {
        const control = node('button', symbol);
        control.type = 'button';
        control.disabled = !item.available;
        control.setAttribute('aria-label', verb + ' ' + item.name);
        control.onclick = () => {
          input.value = String(Number(input.value) + delta);
          input.oninput();
        };
        stepper.append(control);
        if (delta < 0) stepper.append(input);
      }
      row.append(label, stepper); section.append(row);
      rows.push({ row, text: normalize([group.name, item.name, item.description].filter(Boolean).join(' ')) });
    }
    groups.push({ section, rows, value: option.value });
    el('sections').append(section);
  }
  function filterMenu() {
    const query = normalize(el('menu-query').value);
    const selected = el('menu-section').value;
    let matches = 0;
    for (const group of groups) {
      let visible = 0;
      for (const { row, text } of group.rows) {
        row.hidden = (selected !== '' && selected !== group.value) || !text.includes(query);
        if (!row.hidden) visible++;
      }
      group.section.hidden = visible === 0;
      matches += visible;
    }
    const active = Boolean(query || selected);
    el('clear-filters').hidden = !active;
    el('match-count').textContent = !active ? '' : matches === 0 ? 'No matching items.' :
      matches + (matches === 1 ? ' matching item' : ' matching items');
  }
  el('menu-query').oninput = filterMenu;
  el('menu-section').onchange = filterMenu;
  el('clear-filters').onclick = () => {
    el('menu-query').value = '';
    el('menu-section').value = '';
    filterMenu();
    el('menu-query').focus();
  };
  el('section-filter').hidden = groups.length < 2;
  el('menu-tools').hidden = !groups.some(group => group.rows.length);
  if (place.license) el('credit').append(document.createTextNode(place.name + ' · '), anchor(place.license,
    place.license === 'CC0-1.0' ? 'https://creativecommons.org/publicdomain/zero/1.0/' : 'https://creativecommons.org/licenses/by/4.0/'));
  el('table').value = table;
  el('table').oninput = () => {
    const ok = validTable(el('table').value);
    el('table').setCustomValidity(ok ? '' : 'Use letters, digits, spaces or hyphens.');
    el('print-qr').disabled = !ok;
    if (ok) { table = el('table').value.trim(); makeSign(); }
    else { el('qr').replaceChildren(); el('target').removeAttribute('href'); el('target').textContent = 'Use letters, digits, spaces or hyphens.'; }
    updateCart();
  };
  updateCart(); makeSign(); el('sign').hidden = false;
}
try {
  place = await api(base);
  el('name').textContent = place.name;
  el('location').textContent = [place.city, place.category, place.demo ? 'Illustrative listing' : ''].filter(Boolean).join(' · ');
  el('address').textContent = [place.address, place.serviceHours, table && 'Table ' + table].filter(Boolean).join(' · ');
  menu = await api(base + '/storefront');
  readTip = tipControl(el('tips'),menu.tipPercentages ?? [], updateCart);
  drawMenu();
} catch (e) { el('load-status').textContent = e.message; }
try { attempt = JSON.parse(sessionStorage.getItem(storage)); } catch { /* Menu remains available without storage. */ }
if (attempt) await reconcile();

