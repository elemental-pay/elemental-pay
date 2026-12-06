import { RegisterItemLabel } from './loom/components.js';
import { node } from './ui.js';

export function productKey(item, detail, onAdd, onSubtract) {
  const tile = node('div');
  tile.className = 'product-key';
  const add = node('button');
  add.type = 'button';
  add.className = 'key-add';
  add.disabled = !item.available;
  add.onclick = onAdd;

  const label = RegisterItemLabel({ name: item.name, available: item.available, detail });
  const controls = node('span');
  controls.className = 'key-controls';
  const subtract = node('button', '−');
  subtract.type = 'button';
  subtract.className = 'key-subtract';
  subtract.setAttribute('aria-label', 'Remove one ' + item.name);
  subtract.onclick = onSubtract;
  const count = node('span');
  controls.append(subtract, count);
  label.querySelector('.loom-HStack').append(controls);
  tile.append(add, label);

  function setQuantity(quantity) {
    const selected = quantity > 0;
    if (!selected && document.activeElement === subtract) add.focus({ preventScroll: true });
    controls.hidden = !selected;
    count.textContent = '×' + quantity;
    tile.classList.toggle('picked', selected);
    add.setAttribute('aria-label', item.name + ', ' + detail + (selected ? ', ' + quantity + ' on ticket' : ''));
  }

  return { tile, setQuantity };
}
