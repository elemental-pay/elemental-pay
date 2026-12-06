import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { PaymentRequest, PaymentReceipt } from './screens/Payment';
import { TillQR } from './qr';

function Checkout({ host, data, options }) {
  const { quote, paymentRequest: { uri, address, amount, rate } } = data;
  const { received, onClose, onNext, onSimulate, deadline } = options;
  const money = new Intl.NumberFormat(undefined, { style:'currency', currency:quote.currency, currencyDisplay:'narrowSymbol' });
  const total = money.format(quote.totalMinor / 100);
  const [standard, setStandard] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [copied, setCopied] = useState(false);
  const [panel, setPanel] = useState('');
  const [notice, setNotice] = useState('');
  const [side, setSide] = useState(320);
  const [now, setNow] = useState(Date.now);
  const info = useRef(null);
  useLayoutEffect(() => { host.focus({ preventScroll: true }); }, [host, received]);
  useEffect(() => {
    if (received) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [received]);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1800);
    return () => clearTimeout(timer);
  }, [copied]);
  useLayoutEffect(() => {
    const resize = () => setSide(Math.max(100, Math.min(320, host.clientWidth - 32)));
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(host);
    return () => observer.disconnect();
  }, [host]);
  useEffect(() => {
    if (panel) info.current?.showModal();
    else info.current?.close();
  }, [panel]);
  const remaining = Math.max(0, Math.ceil((deadline - now) / 1000));
  const clock = [Math.floor(remaining / 60), remaining % 60].map(n => String(n).padStart(2,'0')).join(':');
  async function share(text) {
    try {
      if (navigator.share) await navigator.share({text});
      else { await navigator.clipboard.writeText(text); setNotice(received ? 'Receipt copied' : 'Payment request copied'); }
    } catch (error) {
      if (error.name !== 'AbortError') setPanel('share');
    }
  }
  async function copyAddress() {
    try { await navigator.clipboard.writeText(address); setCopied(true); }
    catch { setExpanded(true); setNotice('Select the address to copy it.'); }
  }
  const receiptText = [quote.placeName, 'Demo payment received', total, amount + ' ZEC', 'Receipt ' + data.orderID].join('\n');
  const common = { amount: total, equivalent: amount + ' ZEC', network: 'TESTNET · DEMO', onClose };
  return <>
    {received ? <PaymentReceipt {...common} onNextCustomer={onNext} onShare={() => share(receiptText)} /> :
      remaining > 0 ? <PaymentRequest {...common} address={address} qrSize={side} qrCode={<TillQR uri={uri} standard={standard} />}
        standardQR={standard} onDarkQR={() => setStandard(false)} onStandardQR={() => setStandard(true)}
        addressExpanded={expanded} addressCopied={copied} onToggleAddress={() => setExpanded(!expanded)} onCopyAddress={copyAddress}
        ticket={quote.placeName} onViewBill={() => setPanel('bill')} onPrivacyHelp={() => setPanel('privacy')}
        countdownLabel={clock} onShare={() => share(uri)} /> :
        <div className="expired-request"><h2>Payment request expired</h2><button onClick={onClose}>Close checkout</button></div>}
    {!received && remaining > 0 && onSimulate && <button className="demo-command" onClick={() => { if (Date.now() < deadline) onSimulate(); }}>Simulate payment</button>}
    {received && <button className="demo-command" onClick={() => setPanel('bill')}>Receipt details</button>}
    <span role="status" className="checkout-notice">{notice}</span>
    <dialog ref={info} aria-label={panel === 'bill' ? 'Bill details' : panel === 'privacy' ? 'Shielded transfers' : 'Share'} onClose={() => setPanel('')}>
      {panel === 'bill' && <><h2>{received ? 'Demo receipt' : 'Bill details'}</h2><p>{quote.placeName}</p>
        {quote.lines.map(line => <div className="bill-row" key={line.id}><span>{line.quantity} × {line.name}</span><b>{money.format(line.quantity * line.priceMinor / 100)}</b></div>)}
        {quote.tipMinor > 0 && <div className="bill-row"><span>Tip</span><b>{money.format(quote.tipMinor / 100)}</b></div>}
        <div className="bill-row"><strong>Total</strong><strong>{total}</strong></div><small>Demo rate · 1 ZEC = {rate} {quote.currency}</small>
        {received && <button onClick={() => window.print()}>Print receipt</button>}</>}
      {panel === 'privacy' && <><h2>Shielded transfers</h2><p>Shielded transfers hide addresses and amounts on-chain.</p></>}
      {panel === 'share' && <><h2>{received ? 'Share receipt' : 'Share payment request'}</h2><textarea readOnly value={received ? receiptText : uri} onFocus={e => e.target.select()} /></>}
      <button onClick={() => setPanel('')}>Done</button>
    </dialog>
  </>;
}

const roots = new WeakMap();
export function showPaymentRequest(host, data, options) {
  const dialog = host.parentElement;
  dialog.setAttribute('aria-label', options.received ? 'Payment received' : 'Payment request');
  dialog.oncancel = event => {
    if (event.target !== dialog) return;
    event.preventDefault();
    options.onClose();
  };
  dialog.onclick = event => {
    if (event.target !== dialog) return;
    const rect = dialog.getBoundingClientRect();
    if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) options.onClose();
  };
  if (!dialog.open) dialog.showModal();
  host.classList.add('till-checkout');
  const root = roots.get(host) || createRoot(host);
  roots.set(host, root);
  root.render(<Checkout key={data.orderID} host={host} data={data} options={options} />);
}
export function closePaymentRequest(host) {
  host.parentElement.close();
  roots.get(host)?.unmount();
  roots.delete(host);
}
