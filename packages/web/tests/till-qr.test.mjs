import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { tillMatrix } from '../checkout/qr-matrix.mjs';

// Golden vector from Zkool Till's design/figma/assets/preview-qr.json.
test('branded payment QR matches the exported Till module path', () => {
  const uri = 'zcash:utest1qpsw0d7s6e5t7dv8x8yyw5e4v4jh8p5kux6g5v4kthh0nngwh2c5ue2x8p3wxy7qsqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq7egr7p?amount=0.125';
  const { size, path } = tillMatrix(uri);
  assert.equal(size, 69);
  assert.equal(createHash('sha256').update(path).digest('hex'),
    '68a5e671c36fcd22116f7f72ecd35fcd727b67664012b0ebc4e7bf826143c20c');
  assert.notEqual(tillMatrix(uri.replace('0.125', '0.25')).path, path);
});
