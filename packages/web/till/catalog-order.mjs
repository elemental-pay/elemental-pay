// SPDX-License-Identifier: MIT
// Read the compact, fixed-price Schema.org documents published by Atlas and exported by Till.
const currencies = new Set(['USD', 'EUR', 'GBP', 'GEL', 'MXN']);
const offerFields = new Set(['@id', '@type', 'price', 'priceCurrency', 'availability', 'itemOffered']);

function unitPrice(offer) {
  if (offer?.['@type'] !== 'Offer' || Object.keys(offer).some(key => !offerFields.has(key))) {
    throw new Error('Each catalog item needs one unconditional, fixed-price offer.');
  }
  if (typeof offer.price !== 'string' || !/^\d{1,6}(\.\d{1,2})?$/.test(offer.price)) {
    throw new Error('Expected a decimal catalog price with at most two decimal places.');
  }
  const [whole, fraction = ''] = offer.price.split('.');
  const minor = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  if (minor > 10_000_000) throw new Error('Catalog item price exceeds 100,000.');
  return minor;
}

function guestItemURL(value) {
  if (typeof value !== 'string' || !URL.canParse(value)) return undefined;
  const url = new URL(value);
  if (['https:', 'http:'].includes(url.protocol) && !url.username && !url.password) return url.href;
  return undefined;
}

function catalogItems(document) {
  const shop = document?.['@type'] === 'Store';
  const catalog = shop ? document.hasOfferCatalog : document?.hasMenu;
  if (document?.['@context'] !== 'https://schema.org' ||
      !['Store', 'Restaurant', 'CafeOrCoffeeShop'].includes(document['@type']) ||
      catalog?.['@type'] !== (shop ? 'OfferCatalog' : 'Menu') ||
      typeof catalog['@id'] !== 'string' || !catalog['@id'].trim()) {
    throw new Error('Expected a Till or Atlas Schema.org menu or retail catalog.');
  }
  const sections = shop ? catalog.itemListElement : catalog.hasMenuSection;
  if (!Array.isArray(sections) || !sections.length || sections.length > 30) throw new Error('Invalid catalog sections.');
  const items = new Map();
  const groups = [];
  let currency;
  for (const section of sections) {
    const entries = shop ? section?.itemListElement : section?.hasMenuItem;
    if (section?.['@type'] !== (shop ? 'OfferCatalog' : 'MenuSection') ||
        !Array.isArray(entries) || !entries.length || entries.length > 100) {
      throw new Error('Expected a section with inline catalog items.');
    }
    const name = typeof section.name === 'string' && section.name.trim() ? section.name : (shop ? 'Catalog' : 'Menu');
    const group = { name, items: [] };
    if (typeof section['@id'] === 'string' && section['@id'].trim()) group.id = section['@id'];
    groups.push(group);
    for (const entry of entries) {
      const item = shop ? entry?.itemOffered : entry;
      const offer = shop ? entry : item?.offers;
      if (item?.['@type'] !== (shop ? 'Product' : 'MenuItem') ||
          typeof item.identifier !== 'string' || !/^[a-z0-9-]{1,100}$/.test(item.identifier) ||
          typeof item.name !== 'string' || !item.name.trim() || item.name.length > 200) {
        throw new Error('Each item needs a stable catalog ID and name.');
      }
      if (items.has(item.identifier)) throw new Error('Duplicate catalog item ID: ' + item.identifier);
      const priceMinor = unitPrice(offer);
      if (!currencies.has(offer.priceCurrency) || (currency && currency !== offer.priceCurrency)) {
        throw new Error('Expected one supported currency for the catalog.');
      }
      currency = offer.priceCurrency;
      const product = {
        id: item.identifier, name: item.name, priceMinor,
        available: offer.availability === 'https://schema.org/InStock',
      };
      if (typeof item.description === 'string' && item.description.trim()) product.description = item.description;
      const url = guestItemURL(item.url);
      if (url) product.url = url;
      items.set(product.id, product);
      group.items.push(product);
    }
  }
  return { storefront: { catalogID: catalog['@id'], currency, sections: groups }, items };
}

/** Browse the merchant's sections in display order, including items unavailable for online checkout. */
export function readStorefrontCatalog(document) {
  return catalogItems(document).storefront;
}

/** Price an online order from a merchant-selected catalog snapshot and customer quantities. */
export function priceCatalogOrder(document, selections) {
  if (!Array.isArray(selections) || !selections.length) throw new Error('Choose at least one catalog item.');
  const { storefront: { catalogID, currency }, items } = catalogItems(document);
  const lines = new Map();
  let totalMinor = 0;
  for (const selected of selections) {
    const item = items.get(selected?.id);
    if (!item?.available) throw new Error('Selected item is unavailable in this catalog.');
    const quantity = selected.quantity;
    const existing = lines.get(item.id);
    if (!Number.isInteger(quantity) || quantity < 1 || quantity + (existing?.quantity ?? 0) > 999) {
      throw new Error('Choose 1 to 999 of each catalog item.');
    }
    if (existing) existing.quantity += quantity;
    else lines.set(item.id, { id: item.id, name: item.name, priceMinor: item.priceMinor, quantity });
    totalMinor += quantity * item.priceMinor;
  }
  // storeCheckout accepts up to eight whole currency digits.
  if (totalMinor > 9_999_999_999) throw new Error('Order total exceeds the checkout limit.');
  const amount = Math.floor(totalMinor / 100) + '.' + String(totalMinor % 100).padStart(2, '0');
  return { catalogID, lines: [...lines.values()], totalMinor, amount, currency };
}
