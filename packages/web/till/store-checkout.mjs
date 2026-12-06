// SPDX-License-Identifier: MIT
// Server-side Node.js adapter for a single BTCPay Greenfield store.
import { createHmac, timingSafeEqual } from 'node:crypto';

// Greenfield amounts are decimal strings. Preserve every digit, including satoshis and zatoshis.
function decimalAmount(value) {
  if (typeof value !== 'string' || !/^\d{1,8}(\.\d{1,8})?$/.test(value) || !/[1-9]/.test(value)) return null;
  const [whole, fraction = ''] = value.split('.');
  return BigInt(whole + fraction.padEnd(8, '0'));
}

function validatedOrder({ orderID, amount, currency }) {
  if (typeof orderID !== 'string' || !orderID.trim() || orderID.length > 100 ||
      decimalAmount(amount) === null || typeof currency !== 'string' || !/^[A-Z]{3}$/.test(currency)) {
    throw new Error('Invalid order, amount or currency.');
  }
  return { orderID, amount, currency };
}

export function storeCheckout({ server, storeID, apiKey, fetchImpl = fetch }) {
  const base = new URL(server);
  if (base.protocol !== 'https:' || base.username || base.password || base.search || base.hash) {
    throw new Error('Use an HTTPS BTCPay server URL.');
  }
  function segment(id) {
    if (typeof id !== 'string' || !/^[\w-]+$/.test(id)) throw new Error('Invalid store or invoice ID.');
    return encodeURIComponent(id);
  }
  if (!apiKey) throw new Error('A store-scoped API key is required.');
  const invoices = base.href.replace(/\/$/, '') + '/api/v1/stores/' + segment(storeID) + '/invoices';

  async function request(url, body) {
    const response = await fetchImpl(url, {
      method: body ? 'POST' : 'GET', redirect: 'error', signal: AbortSignal.timeout(20000),
      headers: { Authorization: 'token ' + apiKey, 'Content-Type': 'application/json' },
      ...(body && { body: JSON.stringify(body) }),
    });
    if (!response.ok) throw new Error('BTCPay invoice request returned HTTP ' + response.status);
    return response.json();
  }

  function checkStore(invoice) {
    if (!invoice || typeof invoice.id !== 'string' || !invoice.id || invoice.storeId !== storeID) {
      throw new Error('Unexpected invoice or store.');
    }
  }

  function checkOrder(invoice, order) {
    checkStore(invoice);
    if (invoice.metadata?.orderId !== order.orderID || invoice.currency !== order.currency ||
        decimalAmount(invoice.amount) !== decimalAmount(order.amount)) {
      throw new Error('Invoice does not match the saved order, amount and currency.');
    }
  }

  function checkoutURL(invoice) {
    const checkout = new URL(invoice.checkoutLink);
    if (checkout.origin !== base.origin || checkout.username || checkout.password || checkout.protocol !== 'https:') {
      throw new Error('Unexpected checkout URL.');
    }
    return checkout.href;
  }

  return {
    async createCheckout(input) {
      const order = validatedOrder(input);
      const { orderID, amount, currency } = order;
      const invoice = await request(invoices, { amount, currency, metadata: { orderId: orderID, posData: 'Online' } });
      checkOrder(invoice, order);
      return { invoiceID: invoice.id, checkoutURL: checkoutURL(invoice) };
    },
    async recoverCheckout(input) {
      const order = validatedOrder(input);
      const query = new URLSearchParams({ orderId: order.orderID, includeArchived: 'true', take: '2' });
      const matches = await request(invoices + '?' + query);
      if (!Array.isArray(matches)) throw new Error('Unexpected invoice list.');
      if (matches.length === 0) return null;
      if (matches.length > 1) throw new Error('Multiple invoices for this order. Review them in BTCPay.');
      const [invoice] = matches;
      checkOrder(invoice, order);
      const { status, additionalStatus, archived, expirationTime } = invoice;
      if (typeof status !== 'string' || !status || typeof archived !== 'boolean') {
        throw new Error('Missing invoice status or archive state.');
      }
      const payable = status === 'New' && !archived && Number.isSafeInteger(expirationTime) &&
        expirationTime > Date.now() / 1000 && ['None', 'PaidPartial'].includes(additionalStatus);
      return {
        invoiceID: invoice.id, status, additionalStatus, archived,
        checkoutURL: payable ? checkoutURL(invoice) : null,
      };
    },
    async getInvoice(invoiceID, expectedOrder) {
      const order = expectedOrder === undefined ? null : validatedOrder(expectedOrder);
      const invoice = await request(invoices + '/' + segment(invoiceID));
      if (order) checkOrder(invoice, order);
      else checkStore(invoice);
      if (invoice.id !== invoiceID) throw new Error('Unexpected invoice ID.');
      return invoice;
    },
  };
}

// Pass the exact raw request bytes before any JSON middleware has re-encoded them.
export function verifyWebhook(rawBody, signature, secret) {
  if (!secret || typeof signature !== 'string' || !/^sha256=[a-f0-9]{64}$/.test(signature)) return false;
  const expected = createHmac('sha256', secret).update(rawBody).digest();
  return timingSafeEqual(expected, Buffer.from(signature.slice(7), 'hex'));
}
