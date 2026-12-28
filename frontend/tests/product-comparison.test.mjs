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
  assert.deepEqual(row('Refresh rate'),['—','—','—']);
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

test("category templates retain useful missing rows and never mix unrelated fields",()=>{
  const micro={title:"VON VMS-206DGK Digital Solo Microwave Oven - 20L Sand Black",description:"Solo Microwave Capacity: 20 Litres Power Output: 700W; Power Input: 1100W Digital Control 6 Power Levels 6 Auto-cook menus Defrost: by time or weight"};
  const other={title:"Ramtons 20 LITERS DIGITAL MICROWAVE WHITE",description:"Capacity: 20 Liters Microwave power output: 700W 11 microwave power levels 99 minutes digital timer"};
  const result=rows([micro,other]);const row=k=>result.find(x=>x.label===k)?.values;
  assert.deepEqual(row("Capacity"),["20 L","20 L"]);
  assert.deepEqual(row("Microwave output"),["700 W","700 W"]);
  assert.deepEqual(row("Input power"),["1100 W","—"]);
  assert.deepEqual(row("Power levels"),["6","11"]);
  assert.deepEqual(row("Child lock"),["—","—"]);
  assert.equal(row("Screen size"),undefined);
  assert.equal(result.find(x=>x.label==="Microwave output").section,"Cooking");
});
test("classification uses the main product rather than accessory or extra functionality",()=>{
  const cases=[
    ["VON VXC1006TNL Tilt TV Cart, 50 - 98 inch","TV stands"],
    ["VON 287L Vertical Cooler", "Display coolers"],
    ["Von 12/8Kg Front Load Washer & Dryer 1400RPM","Washer dryers"],
    ["Von 10Kg Front Load Dryer, Heat Pump","Tumble dryers"],
    ["Armco ABK-18/24AC 18000/24000 BTU air conditioner wall bracket",null],
    ["VON VAC-183RSTMK 18,000 BTU High Wall Split AC", "Air conditioners"],
    ["1.5 litres jug for RM/391",null],
    ["Smart Bottom Loading Water Dispenser with Ice Maker","Water dispensers"],
    ["VON VBDF6131X Telescopic Concealed Hood, 60cm","Cooker hoods"],
    ["RAMTONS BLENDER+MILL+CHOPPER 1.5 LITERS","Blenders"],
    ["Epson EB W51 Projector","Projectors"],
    ["Mika 60cm 73L built-in oven with air fry","Ovens"],
    ["Kitchen Starter Bundle",null]
  ];for(const [title,expected] of cases)assert.equal(family({title}),expected,title);
});
test("separate washer dryer capacities, no made-up zero or conflated wattage",()=>{
  const washer={title:"Von 12/8Kg Front Load Washer & Dryer 1400RPM, Direct Drive Motor",description:"12/8Kg Dryer with 1400RPM Direct Drive Motor"};
  const values=specs(washer);assert.equal(values.get("wash capacity").value,"12 kg");assert.equal(values.get("dry capacity").value,"8 kg");
  assert.equal(values.get("spin speed").value,"1400 rpm");
  assert.equal(specs({title:"Wine chiller 63 bottles",description:"10 W Interior lamp"}).get("power"),undefined);
  assert.equal(specs({title:"Microwave 20L",description:"30L capacity"}).get("capacity"),undefined);
});
test("all supported current product families have independent schema and grouped row coverage",()=>{
  const {types,schema}=createRequire(import.meta.url)("../scripts/storefront/comparison-templates.js");
  assert.ok(Object.keys(types).length>=50);
  for(const [type,sections] of Object.entries(types)){
    assert.ok(sections.length>0,type);
    assert.ok(schema(type).flatMap(s=>s.fields).length>=8,type);
  }
});
