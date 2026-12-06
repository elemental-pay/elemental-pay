import {api,el,node,anchor} from './ui.js';
let offset=0, revision=0, labels, query=new URLSearchParams();
const limit=20;
async function vocabulary() {
  const terms=await api('/v1/menu-vocabulary?locale='+el('locale').value);
  for(const [control,items] of [['diet',terms.diets],['period',terms.periods]]) {
    const select=el(control), previous=select.value;
    const opts=[new Option('Any',''),...items.map(t=>new Option(t.label,t.id))];
    select.replaceChildren(...opts);
    select.value=previous;
  }
  labels=new Map([...terms.diets,...terms.periods].map(t=>[t.id,t.label]));
}
async function show() {
  const current=++revision;
  try {
    const params=new URLSearchParams(query);
    params.set('offset',offset);params.set('limit',limit);
    const data=await api('/v1/menu-items?'+params);
    if(current!==revision)return;
    el('results').replaceChildren();
    for(const hit of data.items) {
      const item=hit.item, card=node('article');card.className='place';
      const price=new Intl.NumberFormat(query.get('locale'),{style:'currency',currency:hit.currency}).format(item.priceMinor/100);
      card.append(anchor(item.name,'/demo/spots/'+hit.placeID+'/menu#qty-'+item.id),
        node('small',[hit.placeName,hit.sectionName,price,item.available?'':'Unavailable'].filter(Boolean).join(' · ')));
      const metadata=[...item.dietIDs,...item.periodIDs].map(id=>labels.get(id)).concat(item.languageTags);
      if(metadata.length)card.append(node('span',metadata.join(' · ')));
      el('results').append(card);
    }
    el('matches').textContent=data.total+' matching '+(data.total===1?'item':'items');
    el('prev').hidden=offset===0;el('more').hidden=offset+limit>=data.total;
  } catch(e) {
    if(current!==revision)return;
    el('results').replaceChildren();el('matches').textContent=e.message;el('prev').hidden=true;el('more').hidden=true;
  }
}
function search() {
  offset=0;query=new URLSearchParams({locale:el('locale').value});
  for(const [field,param] of [['query','q'],['diet','diet'],['period','period'],['language','language']]) {
    if(el(field).value.trim())query.set(param,el(field).value.trim());
  }
  if(el('available').checked)query.set('available','true');
  return show();
}
el('filters').onsubmit=event=>{event.preventDefault();search();};
el('prev').onclick=()=>{offset=Math.max(0,offset-limit);show();};
el('more').onclick=()=>{offset+=limit;show();};
el('locale').onchange=async()=>{try{await vocabulary();await search();}catch(e){el('matches').textContent=e.message;}};
try {await vocabulary();await search();} catch(e){el('matches').textContent=e.message;}

