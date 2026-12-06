import { el, node, anchor, api } from './ui.js';
import { StatusPill } from './loom/components.js';
import { closePaymentRequest, showPaymentRequest } from './till-payment.js';
import { productKey } from './product-key.js';
import { tipControl } from './tips.js';

const branchID = location.pathname.split('/')[3];
const endpoint = '/v1/places/' + branchID;
const storageKey = 'elemental:register:' + branchID;
const draftKey = storageKey + ':draft';
const items = new Map();
const visibleKeys = new Map();
let quantities = new Map();
const dialog = el('payment-dialog');
let place, catalog, activeSection, attempt, submitting = false;
let readTip = () => 0;

function money(minor, currency = catalog.currency) {
  return new Intl.NumberFormat(undefined, { style: 'currency', currency }).format(minor / 100);
}

function button(label, action) {
  const button = node('button', label);
  button.onclick = action;
  return button;
}

function message(text) {
  el(dialog.open ? 'payment-message' : 'message').textContent = text;
}

function subtotal() {
  let sum = 0;
  for (const [id, quantity] of quantities) sum += items.get(id).priceMinor * quantity;
  return sum;
}

function change(item, delta) {
  const quantity = (quantities.get(item.id) || 0) + delta;
  if (quantity > 999) return message('Choose up to 999 of each product.');
  const next = new Map(quantities);
  if (quantity <= 0) next.delete(item.id);
  else next.set(item.id, quantity);
  try {
    sessionStorage.setItem(draftKey, JSON.stringify({ version: catalog.version, lines: [...next] }));
  } catch {
    return message('The browser could not save this ticket. Check that session storage is available.');
  }
  quantities = next;
  el('cash').value = '';
  message('');
  drawTicket();
  visibleKeys.get(item.id)?.setQuantity(quantities.get(item.id) || 0);
}

function drawTicket() {
  const ticket = el('ticket');
  ticket.replaceChildren();
  let count = 0;
  for (const [id, quantity] of quantities) {
    const item = items.get(id);
    count += quantity;
    const row = node('div');
    row.className = 'ticket-line';
    const name = node('div');
    name.append(node('strong', item.name), node('small', money(item.priceMinor) + ' each'));
    const controls = node('div');
    controls.className = 'stepper';
    for (const [label, delta] of [['−', -1], ['+', 1]]) {
      const control = button(label, () => change(item, delta));
      control.setAttribute('aria-label', (delta > 0 ? 'Increase ' : 'Decrease ') + item.name);
      controls.append(control);
      if (delta < 0) controls.append(node('span', quantity));
    }
    row.append(name, node('b', money(item.priceMinor * quantity)), controls);
    ticket.append(row);
  }
  if (!count) {
    const empty = node('div');
    empty.className = 'empty-ticket';
    const icon = node('i');
    icon.className = 'receipt-icon';
    icon.setAttribute('aria-hidden', 'true');
    empty.append(icon, node('strong', 'Your ticket is empty'), node('span', 'Select a product to start a sale.'));
    ticket.append(empty);
  }
  const base = subtotal();
  const tip = readTip(base);
  const due = money(base + (tip ?? 0));
  el('item-count').textContent = count + (count === 1 ? ' item' : ' items');
  el('total').textContent = due;
  el('due').textContent = tip === null ? 'Check tip amount' : due;
  el('cash').placeholder = 'Exact amount · ' + due;
  el('request-sale').disabled = !count || tip === null;
  el('other-tenders').disabled = !count || tip === null;
  for (const id of ['pay-cash', 'pay-card', 'pay-crypto']) el(id).disabled = !count || tip === null;
  el('jump-ticket').hidden = !count;
  el('jump-ticket').replaceChildren(node('span', 'View ticket'), node('span', count + (count === 1 ? ' item' : ' items') + ' · ' + due));
}

function drawProducts() {
  const query = el('search').value.toLowerCase().trim();
  const keys = el('keys');
  visibleKeys.clear();
  keys.replaceChildren();
  for (const section of catalog.sections) {
    if (activeSection && section !== activeSection) continue;
    for (const item of section.items) {
      if (!(item.name + ' ' + item.id).toLowerCase().includes(query)) continue;
      const detail = item.available ? money(item.priceMinor) : 'Sold out';
      const key = productKey(item, detail, () => {
        const quantity = Number(el('multiple').value);
        if (!Number.isInteger(quantity) || quantity < 1 || quantity > 999) return message('Choose a quantity from 1 to 999.');
        change(item, quantity);
      }, () => change(item, -1));
      key.setQuantity(quantities.get(item.id) || 0);
      visibleKeys.set(item.id, key);
      keys.append(key.tile);
    }
  }
  if (!keys.childElementCount) keys.append(node('p', 'No matching products.'));
}

function cashReceived(total) {
  const text = el('cash').value.trim();
  if (!text) return total;
  if (!/^\d{1,8}(?:\.\d{1,2})?$/.test(text)) throw Error('Enter cash with up to two decimal places.');
  const [whole, cents = ''] = text.split('.');
  const received = Number(whole) * 100 + Number(cents.padEnd(2, '0'));
  if (received < total) throw Error('Cash received is less than the total.');
  return received;
}

function begin(kind) {
  if (attempt || !quantities.size) return;
  try {
    const base = subtotal();
    const tipMinor = readTip(base);
    if (tipMinor === null) throw Error('Enter a valid tip.');
    const total = base + tipMinor;
    const selection = { version: catalog.version, tipMinor, items: Array.from(quantities, ([id, quantity]) => ({ id, quantity })) };
    let body = selection;
    if (kind !== 'crypto') {
      if (place.registerMode === 'staff' && !el('staff').value) throw Error('Enter the cashier credential.');
      const tender = { kind, receivedMinor: kind === 'cash' ? cashReceived(total) : total };
      if (kind === 'external_card') {
        tender.reference = el('reference').value.trim();
        if (!/^[a-zA-Z0-9._-]{1,80}$/.test(tender.reference)) throw Error('Enter the approved transaction reference.');
      }
      body = { selection, tender };
    }
    const saved = { key: crypto.randomUUID(), kind, body, openedAt: Date.now() };
    sessionStorage.setItem(storageKey, JSON.stringify(saved));
    attempt = saved;
    dialog.close();
    submit();
  } catch (error) { message(error.message); }
}

function showReceipt(data) {
  const isCrypto = attempt.kind === 'crypto';
  const fixture = isCrypto && data.state === 'preview';
  const awaiting = fixture && !attempt.simulated;
  el('receipt-lines').hidden = fixture;
  el('result').hidden = fixture;
  if (fixture) {
    el('result-title').textContent = awaiting ? 'Payment request' : 'Payment received';
    el('print').hidden = el('retry').hidden = el('next').hidden = true;
    const nextCustomer = () => el('next').click();
    attempt.openedAt ??= Date.now();
    showPaymentRequest(el('request-qr'), data, {
      received: !awaiting, deadline: attempt.openedAt + 900_000,
      onClose: awaiting ? editTicket : nextCustomer, onNext: nextCustomer,
      onSimulate: () => {
        const completed = { ...attempt, simulated: true };
        try { sessionStorage.setItem(storageKey, JSON.stringify(completed)); }
        catch { return message('The browser could not save the demo receipt.'); }
        attempt = completed;
        showReceipt(data);
      },
    });
    return;
  }
  const final = !isCrypto || ['Settled', 'preview'].includes(data.state);
  el('result-title').textContent = data.state === 'preview' ? 'Demo receipt' : final ? 'Sale receipt' : 'Crypto checkout';
  const box = el('receipt-lines');
  const format = value => money(value, data.quote.currency);
  box.replaceChildren(node('strong', data.quote.placeName), node('small', data.receiptID || data.orderID));
  const line = (label, amount) => {
    const row = node('div');
    row.className = 'receipt-line';
    row.append(node('span', label), node('span', amount));
    box.append(row);
  };
  for (const item of data.quote.lines) line(item.quantity + ' × ' + item.name, format(item.quantity * item.priceMinor));
  if (data.quote.tipMinor) line('Tip', format(data.quote.tipMinor));
  el('result').dataset.complete = String(final);
  const amount = node('div', format(data.quote.totalMinor));
  amount.className = 'receipt-amount';
  box.prepend(amount);
  if (isCrypto) line('Payment state', fixture ? 'Simulated payment' : data.state);
  else if (data.tender === 'cash') {
    line('Cash received', format(data.receivedMinor));
    line('Change', format(data.changeMinor));
  } else line('External terminal', data.terminalReference);
  if (data.checkoutURL) {
    el('wallet').href = data.checkoutURL;
    el('wallet').hidden = false;
  }
  el('retry').hidden = final;
  el('print').hidden = !final;
  el('next').hidden = !final && !['Expired', 'Archived', 'Invalid'].includes(data.state);
}

async function submit() {
  if (!attempt || submitting) return;
  submitting = true;
  const modalCheckout = attempt.kind === 'crypto' && place?.checkout === 'preview';
  el('result').hidden = modalCheckout;
  el('workspace').inert = true;
  if (!modalCheckout) {
    el('workspace').hidden = true;
    el('jump-ticket').hidden = true;
  }
  el('retry').disabled = true;
  el('wallet').hidden = true;
  message('Checking sale…');
  const headers = { 'Content-Type': 'application/json', 'Idempotency-Key': attempt.key };
  if (attempt.kind !== 'crypto' && el('staff').value) headers.Authorization = 'Bearer ' + el('staff').value;
  try {
    const path = attempt.kind === 'crypto' ? '/checkout' : '/counter-sales';
    const data = await api(endpoint + path, { method: 'POST', headers, body: JSON.stringify(attempt.body) });
    el('staff-label').hidden = true;
    message('');
    showReceipt(data);
    if (!el('result').hidden) el('result-title').focus({ preventScroll: true });
  } catch (error) {
    message(error.message);
    el('result').hidden = false;
    el('workspace').hidden = true;
    el('jump-ticket').hidden = true;
    el('result-title').textContent = 'Sale needs attention';
    el('retry').hidden = false;
    if (error.status === 401) {
      el('result').prepend(el('staff-label'));
      el('staff-label').hidden = false;
      el('staff').focus();
    }
    if ([400, 403, 404, 409, 422].includes(error.status)) el('next').hidden = false;
  } finally { submitting = false; el('workspace').inert = false; el('retry').disabled = false; }
}

async function load() {
  if (!branchID) {
    const branches = (await api('/v1/places')).filter(p => p.menuURL && p.registerMode !== 'disabled');
    el('branch').textContent = 'Branch selection';
    document.querySelector('.heading-actions').hidden = true;
    if (!branches.length) message('No register configured. Browse the branch map to view published menus.');
    for (const branch of branches) el('outlets').append(anchor(branch.name + ' · ' + branch.city + ' →', '/demo/register/' + branch.id));
    return;
  }
  attempt = JSON.parse(sessionStorage.getItem(storageKey));
  if (attempt) {
    await submit();
    if (!el('request-qr').parentElement.open) return;
  }
  place = await api(endpoint);
  if (place.registerMode === 'disabled') throw Error('Register unavailable for this branch.');
  catalog = await api(endpoint + '/storefront');
  el('branch').textContent = place.name + ' / ' + place.city;
  el('mode').replaceChildren(StatusPill({ label: place.registerMode === 'demo' ? 'Demo register' : 'Staff register', active: true }));
  el('mode').hidden = false;
  el('guest-link').href = place.menuURL;

  el('staff-label').hidden = place.registerMode !== 'staff';
  el('other-tenders').hidden = place.checkout !== 'preview';
  el('pay-crypto').hidden = place.checkout !== 'btcpay';
  el('pay-crypto').textContent = 'Open crypto checkout';
  for (const section of [null, ...catalog.sections]) {
    const tab = button(section?.name || 'All products', () => {
      activeSection = section;
      for (const sibling of tab.parentElement.children) sibling.setAttribute('aria-pressed', String(sibling === tab));
      drawProducts();
    });
    tab.setAttribute('aria-pressed', String(!section));
    el('sections').append(tab);
    for (const item of section?.items || []) items.set(item.id, item);
  }
  let draft;
  try { draft = JSON.parse(sessionStorage.getItem(draftKey)); }
  catch { message('The saved draft could not be read. Start a new ticket.'); }
  if (draft?.version === catalog.version && Array.isArray(draft.lines)) {
    for (const [id, qty] of draft.lines) if (items.get(id)?.available && Number.isInteger(qty) && qty > 0 && qty <= 999) quantities.set(id, qty);
  } else if (draft?.lines?.length) message('The menu has changed. Start a new ticket with the current prices.');
  const savedTip = draft?.version === catalog.version && Number.isSafeInteger(draft.tipMinor) ? draft.tipMinor : 0;
  readTip = tipControl(el('tips'), catalog.tipPercentages, () => { el('cash').value = ''; drawTicket(); }, savedTip);
  if (savedTip > 0) el('tips').closest('details').open = true;
  drawProducts();
  drawTicket();
  el('workspace').hidden = false;
}

el('search').oninput = drawProducts;
el('request-sale').onclick = () => {
  if (place.checkout === 'preview') begin('crypto');
  else openTenderDialog();
};
function editTicket() {
  const { version, items, tipMinor } = attempt.body;
  try {
    sessionStorage.setItem(draftKey, JSON.stringify({ version, lines: items.map(({ id, quantity }) => [id, quantity]), tipMinor }));
    sessionStorage.removeItem(storageKey);
    closePaymentRequest(el('request-qr'));
    attempt = null;
    if (el('workspace').hidden) location.reload();
    else el('request-sale').focus({ preventScroll: true });
  } catch { message('The browser could not restore the ticket.'); }
}
el('other-tenders').onclick = openTenderDialog;
function openTenderDialog() { el('payment-message').textContent = ''; dialog.showModal(); }
el('dismiss').onclick = () => dialog.close();
el('pay-cash').onclick = () => begin('cash');
el('pay-card').onclick = () => begin('external_card');
el('pay-crypto').onclick = () => begin('crypto');
el('retry').onclick = submit;
el('next').onclick = () => {
  sessionStorage.removeItem(storageKey);
  sessionStorage.removeItem(draftKey);
  history.replaceState(null, '', location.pathname + location.search);
  location.reload();
};
el('print').onclick = () => window.print();
load().catch(error => message(error.message));
