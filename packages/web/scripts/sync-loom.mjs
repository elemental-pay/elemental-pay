// Refresh the checked-in Loom compiler outputs from the reference worktrees.
import { copyFile } from 'node:fs/promises';

const output = new URL('../public/demo/loom/', import.meta.url);
const till = new URL('../../../../zkool-till/design/ir/', import.meta.url);
const atlas = new URL('../../../../../design/atlas/.local/loom/', import.meta.url);
for (const [source, names] of [[till, ['RegisterItemLabel', 'StatusPill']], [atlas, ['PlaceFacts', 'MenuRow']]]) {
  for (const name of names) {
    const file = name + '.ir.json';
    await copyFile(new URL(file, source), new URL(file, output));
  }
}
