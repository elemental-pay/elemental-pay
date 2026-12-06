import qrcodegen from './vendor/qrcodegen.js';

// TillQRCode.swift uses quartile ECC and a four-module quiet zone.
export function tillMatrix(uri, standard = false) {
  const { QrCode } = qrcodegen;
  const code = QrCode.encodeText(uri, standard ? QrCode.Ecc.MEDIUM : QrCode.Ecc.QUARTILE);
  const modules = [];
  for (let y = 0; y < code.size; y++) {
    for (let x = 0; x < code.size; x++) {
      if (code.getModule(x,y)) modules.push('M' + (x+4) + ' ' + (y+4) + 'h1v1h-1z');
    }
  }
  return { size: code.size + 8, path: modules.join('') };
}
