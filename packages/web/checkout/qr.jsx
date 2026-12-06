import { useId, useMemo } from 'react';
import { tillMatrix } from './qr-matrix.mjs';

export function TillQR({ uri, standard }) {
  const id = useId();
  const { size, path } = useMemo(() => tillMatrix(uri, standard), [uri, standard]);
  return <svg className="payment-code" viewBox={'0 0 ' + size + ' ' + size} shapeRendering="crispEdges" aria-label="Zcash testnet payment QR" role="img">
    <defs><linearGradient id={id} x1="0%" y1="0%" x2="100%" y2="100%"><stop stopColor="#174C30"/><stop offset="1" stopColor="#092B22"/></linearGradient></defs>
    <rect width={size} height={size} fill="white"/><path fill={standard ? 'black' : 'url(#' + id + ')'} d={path}/>
  </svg>;
}
