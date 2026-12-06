import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {catalogSnapshot} from '../server/places.mjs';
import {inServiceWindow,menuVocabulary,parseMenuFilters,searchMenuItems} from '../server/menu-index.mjs';
import {priceCatalogOrder} from '../till/catalog-order.mjs';

test('controlled IDs preserve original labels, distinguish language and rendering locale, and keep prices stable', async()=>{
  const doc=JSON.parse(await readFile(new URL('../fixtures/menu.jsonld',import.meta.url)));
  const section=doc.hasMenu.hasMenuSection[0];
  const item=section.hasMenuItem[0];
  doc.hasMenu.hasMenuSection=section; section.hasMenuItem=item;
  doc.hasMenu.inLanguage='en-gb';
  doc.hasMenu.additionalType='urn:merchant-system:service-period:breakfast';
  item.name=[{'@value':'Morning coffee','@language':'en-GB'},{'@value':'Café de la mañana','@language':'es-MX'}];
  item.suitableForDiet=['http://schema.org/VeganDiet',{'@id':'https://schema.org/HalalDiet'},{'@value':'Vegano','@language':'es'},'Local wellness choice'];
  const snapshot=catalogSnapshot(doc), x=snapshot.storefront.sections[0].items[0];
  assert.deepEqual(x.dietIDs,['VeganDiet','HalalDiet']);
  assert.deepEqual(x.unmappedDiets,['Local wellness choice']);
  assert.deepEqual(x.languageTags,['en-GB','es-MX']);
  assert.deepEqual(x.periodIDs,['breakfast']);
  assert.equal(snapshot.doc.hasMenu.hasMenuSection.hasMenuItem.name[1]['@value'],'Café de la mañana');
  assert.equal(priceCatalogOrder(snapshot.priceDoc,[{id:'espresso',quantity:2}]).amount,'5.50');
  const place={id:'cafe',name:'Cafe',menuURL:'/spots/cafe/menu'};
  const source={places:async()=>[place],catalog:async()=>snapshot};
  const search=params=>searchMenuItems(source,parseMenuFilters(new URLSearchParams(params)));
  const matches=await search('language=es&locale=es-ES&diet=VeganDiet&diet=HalalDiet&period=breakfast&q=manana');
  assert.equal(matches.items[0].item.name,'Café de la mañana');
  assert.equal(matches.total,1);
  assert.equal((await search('language=es-AR')).total,0);
  assert.equal((await search('diet=GlutenFreeDiet')).total,0);
  assert.equal((await search('period=lunch')).total,0);
  assert.equal((await search('servingAt=2026-11-22T09:00:00Z')).total,0);
  assert.equal((await search('offset=1')).items.length,0);
  const terms=menuVocabulary('es-MX');
  assert.equal(terms.diets.find(t=>t.id==='VeganDiet').label,'Vegano');
  assert.equal(terms.diets.length,11);
  assert.equal(menuVocabulary('ka-GE').locale,'en');
  for(const params of ['diet=plant-ish','period=lunchish','language=not_a_tag','available=maybe','limit=0','servingAt=09:00']){
    assert.throws(()=>parseMenuFilters(new URLSearchParams(params)));
  }
});
test('overnight windows belong to the starting weekday in the local IANA zone',()=>{
  const w={start:'22:00',end:'02:00',days:['Saturday'],timeZone:'America/New_York'};
  // The two occurrences of 01:30 on the autumn DST transition both belong to Saturday night service.
  assert.ok(inServiceWindow(w,new Date('2026-11-01T05:30:00Z')));
  assert.ok(inServiceWindow(w,new Date('2026-11-01T06:30:00Z')));
  assert.equal(inServiceWindow(w,new Date('2026-11-01T07:00:00Z')),false);
  assert.equal(inServiceWindow(w,new Date('2026-11-02T05:30:00Z')),false);
});

