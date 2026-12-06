import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeOSM } from '../server/osm.mjs';
import { modeFor } from '../server/checkout.mjs';

test('OSM shops and cafés retain source attribution, and only explicitly linked published records inherit an Atlas catalog', () => {
  const feature=(id,tags)=>({type:'Feature',id,geometry:{type:'Point',coordinates:[10,20]},properties:{tags}});
  const data={type:'FeatureCollection',features:[feature('node/123',{amenity:'cafe',name:'Common name','website:menu':'https://example.test/menu'}),
    feature('way/456',{shop:'books',name:'Common name','website:menu':'javascript:example'})]};
  const atlas={id:'atlas-test',name:'Common name',menuURL:'/spots/atlas-test/menu',publishedBranch:true,source:'Atlas merchant'};
  const separate=mergeOSM([atlas],data);
  assert.equal(separate.length,3);
  const linked=mergeOSM([atlas],data,{'node/123':'atlas-test'});
  assert.equal(linked.length,2);
  assert.equal(linked[0].osmURL,'https://www.openstreetmap.org/node/123');
  assert.equal(linked[0].menuURL,atlas.menuURL);
  assert.equal(linked[1].category,'shop');
  assert.equal(linked[1].externalMenuURL,null);
  const withdrawn=mergeOSM([],data,{'node/123':'atlas-test'});
  assert.equal(withdrawn[0].menuURL,null);
  assert.equal(withdrawn[0].externalMenuURL,'https://example.test/menu');
  assert.equal(modeFor({mode:'btcpay',place:'atlas-test'},withdrawn[0]),'disabled');
});

