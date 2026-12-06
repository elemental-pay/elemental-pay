import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { readStorefrontCatalog } from '../till/catalog-order.mjs';

import { indexCatalog } from './menu-index.mjs';
import { mergeOSM } from './osm.mjs';

const fixtures = new URL('../fixtures/', import.meta.url);
const exampleFiles = new Map([['sample-cafe', 'menu.jsonld'], ['sample-shop', 'shop.jsonld']]);
const categories = new Set(['cafe', 'restaurant', 'shop']);
export const placeID = /^[a-z0-9][a-z0-9-]{0,99}$/;

export class Problem extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

async function localJSON(name) {
  return JSON.parse(await readFile(new URL(name, fixtures), 'utf8'));
}

export function catalogSnapshot(doc, serviceWindow = null) {
  try {
    const {normalized,metadata} = indexCatalog(doc);
    const storefront = readStorefrontCatalog(normalized);
    storefront.serviceWindow = serviceWindow;
    const sections = normalized.hasMenu?.hasMenuSection ?? normalized.hasOfferCatalog.itemListElement;
    for (const [i,section] of storefront.sections.entries()) {
      const identifier=sections[i].identifier;
      section.sourceID=typeof identifier==='string' && /^[a-z0-9-]{1,100}$/.test(identifier) ? identifier : null;
      for (const item of section.items) Object.assign(item,metadata.get(item.id));
    }
    const version = createHash('sha256').update(JSON.stringify(doc)).digest('hex');
    return { doc, priceDoc:normalized, storefront, version };
  } catch { throw new Problem(502, 'The published catalog is outside the supported Till profile.'); }
}

export function placeSource(atlasURL, fetchImpl = fetch, overlay = null) {
  const origin = atlasURL && new URL(atlasURL);
  if (origin && (origin.href !== origin.origin + '/' ||
      !(origin.protocol === 'https:' || (origin.protocol === 'http:' && ['localhost','127.0.0.1','[::1]'].includes(origin.hostname))))) {
    throw new Error('Set ATLAS_URL to an HTTPS origin or loopback HTTP origin.');
  }
  async function upstream(path) {
    try {
      const response = await fetchImpl(new URL(path, origin), { redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(8000) });
      if (response.status === 404) throw new Problem(404, 'Public resource unavailable.');
      if (!response.ok) throw new Error();
      return await response.json();
    } catch (error) {
      if (error instanceof Problem) throw error;
      throw new Problem(502, 'Atlas is unavailable.');
    }
  }

  async function places() {
    const spots = origin ? await upstream('/api/spots') : await localJSON('spots.json');
    if (!Array.isArray(spots)) throw new Problem(502, 'Invalid Atlas spot feed.');
    const records = spots.filter(s => categories.has(s.category) && s.geometry?.type === 'Point' &&
      placeID.test(s.id) && Array.isArray(s.geometry.coordinates) && s.geometry.coordinates.length === 2 &&
      s.geometry.coordinates.every(Number.isFinite)).map(s => ({
      id: s.id, name: s.name, category: s.category, city: s.city, address: s.merchant?.address || '',
      country: s.country ?? null, region: s.state ?? null,
      operatingStatus: s.merchant?.operatingStatus ?? null, acceptedPayments: s.merchant?.acceptedPayments ?? null,
      serviceHours: s.merchant?.openingHours || null, coordinates: s.geometry.coordinates, source: s.source, license: s.merchant?.menu?.license || null,
      osmURL: /^https:\/\/www\.openstreetmap\.org\/(node|way|relation)\/\d+$/.test(s.source) ? s.source : null, externalMenuURL: null,
      demo: Boolean(s.merchant?.demo), publishedBranch: Boolean(origin && s.source === 'Atlas merchant' && /^atlas-/.test(s.id)),
      atlasURL: origin ? new URL('/spots/' + s.id, origin).href : null,
      menuURL: s.merchant?.menu ? '/spots/' + s.id + '/menu' : null,
    }));
    return overlay ? mergeOSM(records, overlay.collection, overlay.links) : records;
  }

  async function find(id) {
    const place = (await places()).find(p => p.id === id);
    if (!place) throw new Problem(404, 'Place unavailable.');
    return place;
  }

  async function catalog(place) {
    if (!place.menuURL) throw new Problem(404, 'This place has no published catalog.');
    const path = place.menuURL + '/data?format=jsonld';
    const doc = origin ? await upstream(path) : await localJSON(exampleFiles.get(place.id));
    // Atlas owns the identity of its records even when the feed is served by another host.
    function resolveIDs(value) {
      if (!value || typeof value !== 'object') return;
      for (const [key, child] of Object.entries(value)) {
        if (origin && (key === '@id' || key === 'url') && typeof child === 'string' && child.startsWith('/')) {
          value[key] = new URL(child, origin).href;
        } else resolveIDs(child);
      }
    }
    resolveIDs(doc);
    return catalogSnapshot(doc);
  }
  return { places, find, catalog, origin: origin?.origin || 'fixtures' };
}

