import { createRequire } from 'node:module';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const { family, specs, offers, rows, similarity } = createRequire(import.meta.url)('../scripts/storefront/product-comparison.js');
const tv = (brand, model, description, price) => ({title:brand+' '+model, brand, model, description, attributes:{}, offers:[{sellerName:'Shop',price,priceRefreshStatus:'UNSUPPORTED'}]});
const a=tv('TCL','65C7K','65-inch TCL C7K series 4K QD-Mini LED Google TV, exact model 65C7K.',123900);
const b=tv('TCL','65C8K','65-inch TCL C8K series 4K QD-Mini LED television with Google TV. Official model reference: https://www.tcl.com/eastafrica/en/tvs/c8k',140000);
const c=tv('LG','65QNED80T6B','65-inch QNED 4K television, webOS24 and HDR10. Exact East Africa model 65QNED80T6B.',127000);
test('actual sparse catalogue models compare across brand and within brand',()=>{
  assert.equal(family(a),'Televisions'); assert.equal(family(b),family(a)); assert.equal(family(c),family(a));
  assert.equal(family({title:'Mika 5L air fryer',categoryName:'Electronics'}),'Air fryers');
  assert.equal(family({title:'Legacy Model',categoryName:'TVs'}),'Televisions');
  assert.equal(family({title:'Unknown model',categoryName:'Electronics'}),null);
  assert.equal(family({title:'Samsung TV remote'}),null);
  assert.equal(family({title:'Samsung smartphone charger'}),'Chargers');
  assert.equal(family({title:'Von fan heater'}),'Room heaters');
  assert.equal(family({title:'TCL 55 inch TV with remote control'}),'Televisions');
  assert.equal(family({title:'Armco stand fan with remote control'}),'Fans');
  assert.equal(family({title:'Remote Control for TCL TV'}),null);
  assert.equal(family({title:'Mika 12L air fryer oven'}),'Air fryer ovens');
  assert.equal(family({title:'Pressure cooker with air fryer'}),'Pressure cooker air fryer combos');
});
test('explicit specs only: no refresh rate guess, normalize fields and mark unknown',()=>{
  const r=rows([a,b,c]);
  const row=name=>r.find(x=>x.label===name)?.values;
  assert.deepEqual(row('Screen size'),['65 inch','65 inch','65 inch']);
  assert.deepEqual(row('Display type'),['QD-Mini LED','QD-Mini LED','QNED']);
  assert.deepEqual(row('Operating system'),['Google TV','Google TV','webOS24']);
  assert.equal(row('Refresh rate'),undefined);
  assert.deepEqual(row('Lowest listed price'),['KES 123,900','KES 140,000','KES 127,000']);
  const withRate={...a,attributes:{refreshRate:'144 Hz',boostedMode:'240 Hz'}};
  const combined=rows([withRate,b]);
  assert.deepEqual(combined.find(x=>x.label==='Refresh rate').values,['144 Hz','—']);
  assert.deepEqual(combined.find(x=>x.label==='Boosted Mode').values,['240 Hz','—']);
  assert.equal(specs({title:'Model',description:'Official model reference: https://example.test',attributes:{source:'private',value:{secret:1}}}).size,0);
});
test('never uses Jiji or unavailable offers for price or seller count',()=>{
  assert.deepEqual(offers({offers:[
    {sellerName:'Jiji',price:10,productUrl:'https://jiji.co.ke/item'},
    {sellerName:'Other',price:20,matchStatus:'UNVERIFIED_JIJI'},
    {sellerName:'Sold out',price:40,priceRefreshStatus:'OUT_OF_STOCK'},
    {sellerName:'Shop',price:200},{sellerName:' SHOP ',price:190}, {sellerName:'Other Shop',price:220},
  ]}),{price:190,sellers:2});
  assert.deepEqual(offers({offers:[]}),{price:null,sellers:0});
});
test('wired to catalogue and detail without extra catalogue request',()=>{
  assert.match(fs.readFileSync(new URL('../index.html',import.meta.url),'utf8'),/product-comparison\.js/);
  assert.match(fs.readFileSync(new URL('../scripts/price-marketplace.js',import.meta.url),'utf8'),/Store254ProductCompare\?\.update\(state\.products/);
  assert.match(fs.readFileSync(new URL('../src/comparison-page.ts',import.meta.url),'utf8'),/Compare with other products/);
  assert.doesNotMatch(fs.readFileSync(new URL('../scripts/storefront/product-comparison.js',import.meta.url),'utf8'),/\bfetch\s*\(/);
});

test("share and detail links keep model selection in the URL fragment",()=>{
  assert.match(fs.readFileSync(new URL("../src/comparison-page.ts",import.meta.url),"utf8"),/href="\/#compare=/);
  assert.match(fs.readFileSync(new URL("../scripts/storefront/product-comparison.js",import.meta.url),"utf8"),/u\.hash="compare="/);
});

test("similarity favors same size and display without using a quality ranking",()=>{
  const smaller={...a,description:"32-inch TCL 4K QD-Mini LED Google TV",offers:[]};
  assert.ok(similarity(a,b)>similarity(a,smaller));
  assert.ok(similarity(a,c)>similarity(a,smaller));
});
