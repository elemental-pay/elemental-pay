import { el, node, anchor, api } from './ui.js';
import { MenuRow, PlaceFacts } from './loom/components.js';

export const categoryName = { cafe: 'Café', restaurant: 'Restaurant', shop: 'Shop' };

const drawer = el('place-drawer');
const aboutTab = el('about-tab');
const menuTab = el('menu-tab');
const saved = new Map();
let place, opener, request;

function savedKey() { return 'elemental:saved-place:' + place.id; }

function showSaved() {
  const active = saved.get(place.id) === true;
  el('save-place').setAttribute('aria-pressed', String(active));
  el('save-place').textContent = active ? 'Saved ✓' : 'Save place';
}

el('save-place').onclick = () => {
  const next = !saved.get(place.id);
  saved.set(place.id, next);
  try { localStorage.setItem(savedKey(), String(next)); } catch { /* Session-only when storage is unavailable. */ }
  showSaved();
};

async function loadMenu() {
  if (request) return;
  const controller = new AbortController();
  request = controller;
  const statuses = [el('preview-status'), el('menu-status')];
  const label = menuTab.textContent.toLowerCase();
  for (const status of statuses) status.textContent = 'Loading ' + label + '…';
  try {
    const menu = await api('/v1/places/' + place.id + '/storefront', { signal: controller.signal });
    if (controller.signal.aborted) return;
    const preview = [];
    const sections = [];
    const populated = menu.sections.filter(section => section.items.length);
    const currency = populated.length && new Intl.NumberFormat(undefined, { style: 'currency', currency: menu.currency });
    for (const section of populated) {
      const group = node('section');
      group.append(node('h3', section.name));
      for (const item of section.items) {
        const row = MenuRow({
          name: item.name, price: currency.format(item.priceMinor / 100), available: item.available,
          detail: item.description || '', dietary: (item.dietIDs || []).map(id => id.replace(/Diet$/, '')).join(' · '),
          allergens: item.allergens?.length ? 'Allergens · ' + item.allergens.join(', ') : '',
        });
        group.append(row);
        if (preview.length < 3) preview.push(row.cloneNode(true));
      }
      sections.push(group);
    }
    el('drawer-menu').replaceChildren(...sections);
    el('preview-items').replaceChildren(...preview);
    el('view-full-menu').hidden = !preview.length;
    for (const status of statuses) status.textContent = sections.length ? '' : 'The published ' + label + ' is empty.';
  } catch {
    if (controller.signal.aborted) return;
    for (const status of statuses) {
      const retry = node('button', 'Try again');
      retry.onclick = loadMenu;
      status.replaceChildren(document.createTextNode('Couldn’t load the ' + label + '. '), retry);
    }
  } finally {
    if (request === controller) request = null;
  }
}

function showTab(tab) {
  for (const button of [aboutTab, menuTab]) {
    const selected = tab === button;
    button.setAttribute('aria-selected', String(selected));
    button.tabIndex = selected ? 0 : -1;
    el(button.getAttribute('aria-controls')).hidden = !selected;
  }
  drawer.querySelector('.drawer-scroll').scrollTop = 0;
}

el('view-full-menu').onclick = () => {
  showTab(menuTab);
  menuTab.focus();
};

for (const tab of [aboutTab, menuTab]) {
  tab.onclick = () => showTab(tab);
  tab.onkeydown = event => {
    if (menuTab.hidden || !['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    let next = tab === aboutTab ? menuTab : aboutTab;
    if (event.key === 'Home') next = aboutTab;
    if (event.key === 'End') next = menuTab;
    showTab(next);
    next.focus();
  };
}

export function openPlace(selected, trigger) {
  request?.abort();
  request = null;
  place = selected;
  opener = trigger;
  const shop = place.category === 'shop';
  el('drawer-title').textContent = place.name;
  el('drawer-subtitle').textContent = [categoryName[place.category], place.city, place.demo && 'Demo branch'].filter(Boolean).join(' · ');
  el('branch-image').hidden = !(place.demo && place.id === 'sample-cafe');
  el('facts').replaceChildren(PlaceFacts({
    cuisine: categoryName[place.category], address: place.address || place.city,
    hours: place.serviceHours || 'Opening hours unpublished',
  }));
  el('directions').href = 'https://www.openstreetmap.org/directions?to=' + encodeURIComponent(place.coordinates.slice().reverse().join(','));
  if (!saved.has(place.id)) {
    try { saved.set(place.id, localStorage.getItem(savedKey()) === 'true'); } catch { /* Default to unsaved. */ }
  }
  showSaved();
  const sources = el('sources');
  sources.replaceChildren();
  if (place.atlasURL) sources.append(anchor('Place on Atlas ↗', place.atlasURL));
  if (place.osmURL) sources.append(anchor('© OpenStreetMap contributors', place.osmURL));
  const links = el('drawer-links');
  links.replaceChildren();
  if (place.menuURL) links.append(anchor(shop ? 'Open catalog' : 'Open guest menu', place.menuURL));
  else if (place.externalMenuURL) links.append(anchor('Merchant menu ↗', place.externalMenuURL));
  else sources.append(node('p', 'No published menu yet.'));
  if (place.menuURL && place.registerMode !== 'disabled') links.append(anchor('Open register', '/demo/register/' + place.id));
  links.hidden = !links.childElementCount;
  menuTab.hidden = !place.menuURL;
  menuTab.textContent = shop ? 'Catalog' : 'Menu';
  el('menu-preview').hidden = !place.menuURL;
  el('preview-title').textContent = menuTab.textContent + ' preview';
  el('view-full-menu').textContent = shop ? 'View full catalog' : 'View full menu';
  el('view-full-menu').hidden = true;
  el('preview-items').replaceChildren();
  el('preview-status').textContent = '';
  el('drawer-menu').replaceChildren();
  el('menu-status').textContent = '';
  showTab(aboutTab);
  drawer.showModal();
  if (place.menuURL) loadMenu();
}

el('drawer-close').onclick = () => drawer.close();
drawer.addEventListener('click', event => {
  if (event.target !== drawer) return;
  const bounds = drawer.getBoundingClientRect();
  if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) drawer.close();
});
drawer.addEventListener('close', () => {
  if (drawer.open) return;
  request?.abort();
  request = null;
  opener?.focus({ preventScroll: true });
});
