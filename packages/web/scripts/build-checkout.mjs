import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';

const path = relative => fileURLToPath(new URL('../' + relative, import.meta.url));
await build({
  entryPoints: [path('checkout/checkout.jsx')],
  outfile: path('public/demo/till-payment.js'),
  bundle: true,
  minify: true,
  legalComments: 'inline',
  format: 'esm',
  jsx: 'automatic',
  alias: { '@loom/primitives': path('checkout/primitives.jsx') },
  define: { 'process.env.NODE_ENV': '"production"' },
});
