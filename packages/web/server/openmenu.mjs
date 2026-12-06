import { readFile } from 'node:fs/promises';
import { inServiceWindow } from './menu-index.mjs';
import { catalogSnapshot, placeID, Problem } from './places.mjs';

// Mount a merchant-reviewed bundle. An Atlas branch remains the payment identity.
export async function openMenuSource(file, atlas, now = () => new Date()) {
  const bundle = JSON.parse(await readFile(file, 'utf8'));
  const { id, service, catalog } = bundle;
  if (bundle.format !== 'merchant-system/openmenu-place-v1' || !placeID.test(id) ||
      catalog?.['@type'] !== 'Restaurant' || catalog['@id'] !== '/spots/' + id ||
      typeof catalog.name !== 'string' || !catalog.name.trim() || typeof bundle.city !== 'string') {
    throw new Error('Invalid OpenMenu place bundle.');
  }
  catalogSnapshot(catalog);
  const coordinates = [catalog.geo?.longitude, catalog.geo?.latitude];
  if (!coordinates.every(Number.isFinite) || Math.abs(coordinates[0]) > 180 || Math.abs(coordinates[1]) > 90) {
    throw new Error('Invalid OpenMenu place coordinates.');
  }
  let window = null;
  if (service !== null) {
    const time = /^(?:[01][0-9]|2[0-3]):[0-5][0-9]$/;
    if (!service || !time.test(service.start) || !time.test(service.end) || service.start === service.end ||
        typeof service.timeZone !== 'string' || !service.timeZone) throw new Error('Invalid OpenMenu service window.');
    window = {...service, days:['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday']};
    inServiceWindow(window,new Date(0));
  }
  const place = {
    id, name: catalog.name, category: 'restaurant', city: bundle.city, address: catalog.address || '',
    coordinates, source: 'OpenMenu XML', license: null, demo: false, publishedBranch: false,
    atlasURL: null, externalMenuURL: null, osmURL: null, menuURL: '/spots/' + id + '/menu',
    serviceHours: service ? service.start + '–' + service.end + ' (' + service.timeZone + ')' : null,
  };
  async function places() {
    const upstream = atlas ? await atlas.places() : [];
    if (upstream.some(p => p.id === id)) throw new Problem(502, 'OpenMenu and Atlas place IDs collide.');
    return [...upstream, place];
  }
  return {
    origin: atlas?.origin || 'openmenu', label: atlas ? 'Public places from Atlas and OpenMenu' : 'Places from OpenMenu',
    places,
    async find(key) {
      const match = (await places()).find(p => p.id === key);
      if (!match) throw new Problem(404, 'Place unavailable.');
      return match;
    },
    async catalog(p) {
      if (p.id !== id) return atlas.catalog(p);
      const doc = structuredClone(catalog);
      if (window && !inServiceWindow(window,now())) {
          for (const section of doc.hasMenu.hasMenuSection) {
            for (const item of section.hasMenuItem) item.offers.availability = 'https://schema.org/OutOfStock';
          }
      }
      return catalogSnapshot(doc,window);
    },
  };
}

