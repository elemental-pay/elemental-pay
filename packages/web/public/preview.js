import { api, el } from './demo/ui.js';
import { showPaymentRequest, closePaymentRequest } from './demo/till-payment.js';
import { productKey } from './demo/product-key.js';

try {
  const base = '/v1/places/sample-cafe';
  const [place, menu] = await Promise.all([api(base), api(base + '/storefront')]);
  const pay = el('preview-pay');
  pay.hidden = place.checkout !== 'preview';
  let attempt;
  const products = menu.sections.flatMap(section => section.items);
  const keys = ['espresso', 'flat-white', 'croissant', 'iced-tea']
    .map(id => products.find(item => item.id === id)).filter(Boolean);
  const quantities = new Map([['espresso', 2], ['flat-white', 1]]);
  const format = new Intl.NumberFormat(undefined, { style:'currency', currency:menu.currency });
  const tiles = keys.map(item => {
    function change(delta) {
      const quantity = (quantities.get(item.id) || 0) + delta;
      quantities.set(item.id, Math.max(0, Math.min(999, quantity)));
      update();
    }
    const detail = item.available ? format.format(item.priceMinor / 100) : 'Sold out';
    const key = productKey(item, detail, () => change(1), () => change(-1));
    el('preview-keys').append(key.tile);
    return key;
  });
  function update() {
    attempt = null;
    el('preview-error').textContent = '';
    let count = 0, total = 0;
    keys.forEach((item, index) => {
      const quantity = item.available ? quantities.get(item.id) || 0 : 0;
      count += quantity;
      total += quantity * item.priceMinor;
      tiles[index].setQuantity(quantity);
    });
    el('preview-total').textContent = format.format(total / 100);
    el('preview-count').textContent = count + (count === 1 ? ' item' : ' items');
    pay.disabled = count === 0;
    el('preview-clear').disabled = count === 0;
  }
  pay.onclick = async () => {
    if (place.checkout !== 'preview') return;
    pay.disabled = true;
    el('preview-catalog').inert = true;
    try {
      attempt ??= crypto.randomUUID();
      const items = [...quantities].filter(([, quantity]) => quantity > 0).map(([id, quantity]) => ({ id, quantity }));
      const result = await api(base + '/checkout', {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'Idempotency-Key': attempt },
        body: JSON.stringify({ version: menu.version, items }),
      });
      showPaymentRequest(el('preview-qr'), result, { deadline: Date.now() + 900_000, onClose: backToItems });
    } catch (error) { el('preview-error').textContent = error.message; }
    finally { el('preview-catalog').inert = false; pay.disabled = false; }
  };
  function backToItems() {
    closePaymentRequest(el('preview-qr'));
    pay.focus({ preventScroll: true });
  }
  el('preview-clear').onclick = () => { quantities.clear(); update(); };
  update();
} catch {
  el('preview-count').textContent = 'Preview menu unavailable.';
}
