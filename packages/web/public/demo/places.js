import { el, node, api } from './ui.js';
import { openPlace, categoryName } from './drawer.js';

let map;
let places = [];
let markers = [];
let selectedID;

function icon(category) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  const use = document.createElementNS(svg.namespaceURI, 'use');
  use.setAttribute('href', '#icon-' + category);
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.append(use);
  return svg;
}

function select(place, trigger) {
  selectedID = place.id;
  for (const element of document.querySelectorAll('[data-place-id]')) {
    element.classList.toggle('selected', element.dataset.placeId === selectedID);
  }
  if (map) map.easeTo({
    center: place.coordinates, zoom: Math.max(14, map.getZoom()),
    duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 240,
  });
  openPlace(place, trigger);
}

function placeButton(place, isPin) {
  const button = node('button');
  button.type = 'button';
  button.className = isPin ? 'pin' : 'place';
  button.dataset.placeId = place.id;
  button.dataset.category = place.category;
  button.classList.toggle('selected', place.id === selectedID);
  button.setAttribute('aria-haspopup', 'dialog');
  button.setAttribute('aria-controls', 'place-drawer');
  button.append(icon(place.category));
  if (isPin) {
    button.setAttribute('aria-label', place.name);
    button.title = place.name;
  } else {
    const label = node('span');
    label.append(node('strong', place.name), node('small', categoryName[place.category] + ' · ' + place.city));
    const arrow = node('span', '›');
    arrow.setAttribute('aria-hidden', 'true');
    button.append(label, arrow);
  }
  button.onclick = () => select(place, button);
  return button;
}

// Preserve spatial selection on devices without a GPU map renderer.
function drawFallback(visible) {
  const layer = el('map');
  layer.classList.add('locator');
  layer.replaceChildren();
  if (!visible.length) return;
  const longitudes = visible.map(p => p.coordinates[0]);
  const latitudes = visible.map(p => p.coordinates[1]);
  const west = Math.min(...longitudes), east = Math.max(...longitudes);
  const north = Math.max(...latitudes), south = Math.min(...latitudes);
  for (const place of visible) {
    const pin = placeButton(place, true);
    const [lon, lat] = place.coordinates;
    pin.style.left = (east === west ? 50 : 16 + 68 * (lon - west) / (east - west)) + '%';
    pin.style.top = (north === south ? 50 : 23 + 54 * (north - lat) / (north - south)) + '%';
    layer.append(pin);
  }
}

function draw() {
  const query = el('search').value.toLowerCase().trim();
  const category = el('category').value;
  const visible = places.filter(place => (!category || place.category === category) &&
    [place.name, place.city, place.address].some(text => text.toLowerCase().includes(query)));
  el('places').replaceChildren(...visible.map(p => placeButton(p, false)));
  el('notice').textContent = visible.length ? visible.length + (visible.length === 1 ? ' place' : ' places') : 'No matching places.';
  if (!map) return drawFallback(visible);
  for (const marker of markers) marker.remove();
  markers = visible.map(place => new maplibregl.Marker({ element: placeButton(place, true) })
    .setLngLat(place.coordinates).addTo(map));
  if (visible.length) {
    const bounds = new maplibregl.LngLatBounds();
    for (const place of visible) bounds.extend(place.coordinates);
    map.fitBounds(bounds, { padding: 48, maxZoom: 15, duration: 0 });
  }
}

function mapError() {
  el('map-status').hidden = false;
  el('map-status').textContent = 'Basemap unavailable · branch locations';
}

try {
  const [config, list] = await Promise.all([api('/config.json'), api('/v1/places')]);
  places = list;
  el('map').classList.toggle('osm-night', !config.mapStyle);
  el('dataset').textContent = config.sourceLabel || (config.fixtures ? 'Demo branches in Tbilisi' : 'Public places from Atlas');
  try {
    maplibregl.setWorkerUrl(globalThis.tillMapWorkerURL);
    map = new maplibregl.Map({
      container: 'map', center: [44.8, 41.7], zoom: 13,
      style: config.mapStyle || { version: 8, sources: { osm: { type: 'raster', tileSize: 256, maxzoom: 19,
        tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
        attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' } },
        layers: [{ id: 'streets', type: 'raster', source: 'osm' }] },
    });
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }));
    map.on('error', mapError);
  } catch {
    map?.remove();
    map = null;
    mapError();
  }
  draw();
  el('search').oninput = draw;
  el('category').onchange = draw;
} catch (error) { el('notice').textContent = error.message; }
