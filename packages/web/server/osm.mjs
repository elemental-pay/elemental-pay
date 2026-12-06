import { readFile } from 'node:fs/promises';

const osmID = /^(node|way|relation)\/[1-9]\d*$/;
function menuLink(text) {
  if (typeof text !== 'string' || !URL.canParse(text)) return null;
  const url = new URL(text);
  return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password ? url.href : null;
}

// Input is an operator-selected OSM point extract. Publication and payment eligibility stay with Atlas.
export function mergeOSM(places, collection, links = {}) {
  if (collection.type !== 'FeatureCollection' || !Array.isArray(collection.features)) throw Error('Expected OSM GeoJSON FeatureCollection.');
  const merged = new Map(places.map(p => [p.id, {...p}]));
  const bySource = new Map(places.map(p => [p.source, p.id]));
  for (const feature of collection.features) {
    const properties = feature.properties || {};
    const tags = properties.tags || properties;
    const ref = feature.id || properties['@id'];
    const coordinates = feature.geometry?.coordinates;
    const category = ['cafe','restaurant'].includes(tags.amenity) ? tags.amenity :
      (typeof tags.shop === 'string' && !['','no','vacant'].includes(tags.shop) ? 'shop' : null);
    if (!osmID.test(ref) || !category || feature.geometry?.type !== 'Point' || !Array.isArray(coordinates) ||
        coordinates.length !== 2 || !coordinates.every(Number.isFinite) || Math.abs(coordinates[0]) > 180 || Math.abs(coordinates[1]) > 90) continue;
    const osmURL = 'https://www.openstreetmap.org/' + ref;
    const externalMenuURL = menuLink(tags['website:menu']);
    const id = 'osm-' + ref.replace('/', '-');
    const matched = merged.get(links[ref]) || merged.get(bySource.get(osmURL)) || merged.get(id);
    if (matched) {
      matched.osmURL = osmURL;
      matched.externalMenuURL = externalMenuURL;
      continue;
    }
    merged.set(id, { id, name: typeof tags.name === 'string' ? tags.name : 'Unnamed ' + category, category,
      city: String(tags['addr:city'] || ''), address: [tags['addr:housenumber'], tags['addr:street']].filter(Boolean).join(' '),
      coordinates, source: osmURL, osmURL, externalMenuURL, license: null, demo: false, publishedBranch: false, atlasURL: null, menuURL: null });
  }
  return [...merged.values()];
}
export async function osmOverlay(filename, linksFile) {
  const load = async file => JSON.parse(await readFile(file,'utf8'));
  return { collection: await load(filename), links: linksFile ? await load(linksFile) : {} };
}

