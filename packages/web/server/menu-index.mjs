import vocabulary from '../spec/menu-vocabulary.json' with { type: 'json' };

const list = value => value == null ? [] : Array.isArray(value) ? value : [value];
const unique = values => [...new Set(values)];
const fold = value => value.normalize('NFKD').replace(/\p{M}/gu,'').trim().toLowerCase();
const textKey = value => fold(value).replace(/[-_\s]+/g,' ');
const language = value => {
  if (typeof value !== 'string' || !value) return null;
  try { return Intl.getCanonicalLocales(value)[0]; } catch { return null; }
};
function indexTerms(terms) {
  const index = new Map();
  for (const term of terms) {
    for (const value of [term.id, term.uri, ...Object.values(term.labels)]) index.set(textKey(value),term.id);
    if (term.uri.startsWith('https://schema.org/')) index.set(textKey(term.uri.replace('https:', 'http:')),term.id);
  }
  return index;
}
const diets = indexTerms(vocabulary.diets), periods = indexTerms(vocabulary.periods);
const valid = terms => new Set(terms.map(t=>t.id));
const dietIDs = valid(vocabulary.diets), periodIDs = valid(vocabulary.periods);
const scalarText = v => typeof v === 'string' ? v : v?.['@id'] ?? v?.['@value'] ?? v?.name;
function values(value) { return list(value).map(scalarText).filter(v=>typeof v==='string' && v.trim()); }

export function menuVocabulary(locale='en') {
  const tag = language(locale);
  if (!tag) throw new RangeError('Invalid label locale. Use a BCP 47 language tag.');
  const display = vocabulary.labelLocales.find(id=>id===tag || tag.startsWith(id+'-')) || vocabulary.defaultLocale;
  const translate = terms => terms.map(({id,uri,labels})=>({id,uri,label:labels[display]}));
  return {version:vocabulary.version,locale:display,labelLocales:vocabulary.labelLocales,
    diets:translate(vocabulary.diets),periods:translate(vocabulary.periods),weekdays:translate(vocabulary.weekdays)};
}

function textVariants(value) {
  return list(value).flatMap(entry => {
    const text = typeof entry === 'string' ? entry : entry?.['@value'];
    return typeof text === 'string' && text.trim() ? [{text,language:language(entry?.['@language'])}] : [];
  });
}
function languageValues(node) {
  return list(node?.inLanguage).map(v=>typeof v==='string' ? v : v?.alternateName ?? scalarText(v)).filter(v=>typeof v==='string');
}
function declaredPeriods(...nodes) {
  const ids = [], unknown = [];
  for (const n of nodes) {
    for (const label of values(n?.['urn:merchant-system:service-period-label'])) {
      const direct = periods.get(textKey(label));
      if (direct) ids.push(direct);
      else {
        const parts = label.split(/[-,]/).map(s=>periods.get(textKey(s)));
        if (parts.length>1 && parts.every(Boolean)) ids.push(...parts); else unknown.push(label);
      }
    }
    for (const value of [...values(n?.additionalType),...values(n?.keywords)]) {
      const id = periods.get(textKey(value));
      if (id) ids.push(id);
      else if (value.startsWith('urn:merchant-system:service-period:')) unknown.push(value);
    }
  }
  return {ids:unique(ids),unknown:unique(unknown)};
}

// Keep linked data intact. Project inline language strings and one-or-many lists for the Till reader.
export function indexCatalog(doc) {
  const normalized = structuredClone(doc);
  const food = doc['@type'] !== 'Store';
  const menu = food ? normalized.hasMenu : normalized.hasOfferCatalog;
  const sectionsKey = food ? 'hasMenuSection' : 'itemListElement';
  const entriesKey = food ? 'hasMenuItem' : 'itemListElement';
  const metadata = new Map();
  if (!menu || typeof menu !== 'object') return {normalized,metadata};
  menu[sectionsKey] = list(menu[sectionsKey]);
  for (const section of menu[sectionsKey]) {
    const sectionName=textVariants(section.name)[0]?.text;
    if (sectionName) section.name=sectionName;
    section[entriesKey] = list(section[entriesKey]);
    for (const entry of section[entriesKey]) {
      const item = food ? entry : entry.itemOffered;
      if (!item) continue;
      const titles=textVariants(item.name), descriptions=textVariants(item.description);
      const rawDiets=values(food ? item.suitableForDiet : item['urn:merchant-system:diet']);
      const allergens=item['urn:merchant-system:allergens'];
      if (allergens !== undefined && (!Array.isArray(allergens) || allergens.length>20 ||
        allergens.some(label=>typeof label!=='string' || !label.trim() || label.length>200))) {
        throw new Error('Invalid publisher allergen declarations.');
      }
      const knownDiets=unique(rawDiets.map(v=>diets.get(textKey(v))).filter(Boolean));
      const unmappedDiets=rawDiets.filter(v=>!diets.has(textKey(v)));
      const period=declaredPeriods(menu,section,item);
      const aliases = {english:'en',spanish:'es','español':'es',georgian:'ka','ქართული':'ka'};
      const langs = [item,section,menu,doc].map(languageValues).find(l=>l.length) || [];
      const asLanguage=v=>language(Object.hasOwn(aliases,v.toLowerCase()) ? aliases[v.toLowerCase()] : v);
      const languageTags=unique([...langs.map(asLanguage),...titles.map(t=>t.language)].filter(Boolean));
      metadata.set(item.identifier,{...(typeof item.description==='string' && {description:item.description}),
        allergens:allergens ?? null,dietIDs:knownDiets,periodIDs:period.ids,languageTags,unmappedDiets,
        unmappedPeriods:period.unknown,unmappedLanguages:langs.filter(v=>!asLanguage(v)),titles});
      if (titles.length) item.name=titles[0].text;
      if (descriptions.length) item.description=descriptions[0].text;
    }
  }
  return {normalized,metadata};
}

const bounds = (text, fallback, min, max) => {
  if(text===null) return fallback;
  if(!/^\d+$/.test(text) || Number(text)<min || Number(text)>max) throw new RangeError('Invalid search pagination.');
  return Number(text);
};
export function parseMenuFilters(params) {
  const requiredDiets=params.getAll('diet'), requiredPeriods=params.getAll('period');
  if (requiredDiets.some(id=>!dietIDs.has(id)) || requiredPeriods.some(id=>!periodIDs.has(id))) {
    throw new RangeError('Unknown diet or service period ID. See /v1/menu-vocabulary.');
  }
  const tag=params.has('language') ? language(params.get('language')) : null;
  if(params.has('language') && !tag) throw new RangeError('Invalid content language.');
  const available=params.get('available');
  if(available!==null && !['true','false'].includes(available)) throw new RangeError('Invalid availability filter.');
  const stamp=params.get('servingAt');
  if(stamp!==null && (!/^\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d(?:\.\d{1,3})?)?(?:Z|[+-]\d\d:\d\d)$/i.test(stamp) || !Number.isFinite(Date.parse(stamp)))) {
    throw new RangeError('servingAt requires an ISO timestamp with UTC or an explicit offset.');
  }
  const locale=language(params.get('locale') ?? 'en');
  if(!locale) throw new RangeError('Invalid display locale.');
  return {diets:requiredDiets,periods:requiredPeriods,language:tag,locale,q:fold(params.get('q') || ''),
    servingAt:stamp ? new Date(stamp) : null, available:available===null ? null : available==='true',placeID:params.get('placeID'),
    limit:bounds(params.get('limit'),50,1,200),offset:bounds(params.get('offset'),0,0,1_000_000)};
}
function matchesLanguage(tag,range) { return tag===range || tag.startsWith(range+'-'); }
function displayTitle(titles,locale,fallback) {
  const base=locale.split('-')[0];
  return (titles.find(t=>t.language===locale) || titles.find(t=>t.language && matchesLanguage(t.language,base)))?.text || fallback;
}

// Rebuild from published snapshots so a withdrawn menu or closed service window stops matching.
export async function searchMenuItems(source,filters) {
  const places=filters.placeID ? [await source.find(filters.placeID)] : await source.places();
  const hits=[];
  for (const place of places.filter(p=>p.menuURL).sort((a,b)=>a.id.localeCompare(b.id,'en'))) {
    let snapshot;
    try {snapshot=await source.catalog(place);} catch(err) {if(err.status===404)continue;throw err;}
    const {storefront,version}=snapshot;
    if (filters.servingAt && (!storefront.serviceWindow || !inServiceWindow(storefront.serviceWindow,filters.servingAt))) continue;
    for(const section of storefront.sections) for(const item of section.items) {
      if(filters.available!==null && filters.available!==item.available) continue;
      if(!filters.diets.every(id=>item.dietIDs.includes(id))) continue;
      if(filters.periods.length && !filters.periods.some(id=>item.periodIDs.includes(id))) continue;
      if(filters.language && !item.languageTags.some(tag=>matchesLanguage(tag,filters.language))) continue;
      if(filters.q && ![place.name,section.name,item.description||'',...item.titles.map(t=>t.text)].some(text=>fold(text).includes(filters.q))) continue;
      hits.push({placeID:place.id,placeName:place.name,sectionName:section.name,version,currency:storefront.currency,
        item:{...item,name:displayTitle(item.titles,filters.locale,item.name)},serviceWindow:storefront.serviceWindow});
    }
  }
  return {vocabularyVersion:vocabulary.version,total:hits.length,offset:filters.offset,limit:filters.limit,
    items:hits.slice(filters.offset,filters.offset+filters.limit)};
}


export function inServiceWindow(window, instant) {
  const parts=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:window.timeZone,weekday:'long',hour:'2-digit',
    minute:'2-digit',hourCycle:'h23'}).formatToParts(instant).map(p=>[p.type,p.value]));
  const time=parts.hour+':'+parts.minute;
  const days=vocabulary.weekdays.map(w=>w.id);
  if(window.start < window.end) return window.days.includes(parts.weekday) && time>=window.start && time<window.end;
  const previous=days[(days.indexOf(parts.weekday)+6)%7];
  return (time>=window.start && window.days.includes(parts.weekday)) || (time<window.end && window.days.includes(previous));
}
