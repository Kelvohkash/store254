import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const source = path => readFileSync(new URL(path, import.meta.url), "utf8");
const script = source("../scripts/price-marketplace.js");
const categories = JSON.parse(source("../scripts/storefront/marketplace-categories.json"));
const byId = id => categories.find(c => c.id === id);
const predicate = runInNewContext(
  script.slice(script.indexOf(" const norm="), script.indexOf(" const money=")) +
  script.slice(script.indexOf(" function productCategory("), script.indexOf(" function searchMatch(")) +
  "\nfilterCategory", {state:{categories}}
);
const match = (title,id,categoryName=null) => predicate({title,categoryName},byId(id));

test("unassigned published appliances match both Home & living and Appliances", () => {
  for(const title of [
    "LG F0L9DGP2S 15kg/8kg front-load washer dryer, AI DD, steam and ThinQ",
    "LG DFC435FP 14-place QuadWash steam dishwasher",
    "Armco AKT-161CD(W) 1.7L corded electric kettle, white",
    "Armco AFS-16BRC 16-inch stand fan with remote",
    "Mika MFS1832RBS 18-inch stand fan with remote, black and silver",
    "Mika MBV15101FDBG built-in oven",
    "Ailyons HD198A-S electric dry iron",
    "Ailyons AF-389 AIR FRYER",
    "Armco ADF-S60(SS) 6L deep fryer",
    "Armco AJB-2000GD 11-in-1 food processor",
    "Armco AFH-Q3BAR 1000W quartz heater",
    "Mika MCF420W 410L chest freezer"
  ]) {
    assert.equal(match(title,"appliances"),true,title);
    assert.equal(match(title,"home"),true,title);
    assert.equal(match(title,"groceries"),false,title);
  }
});

test("rice cookers and food processors do not belong in food or groceries", () => {
  for (const title of ["Ailyons RCX-18B01 rice cooker","Armco 11-in-1 food processor"]) {
    assert.equal(match(title,"appliances"),true);
    assert.equal(match(title,"groceries"),false);
    assert.equal(match(title,"food"),false);
  }
  assert.equal(match("Pishori rice 5kg","groceries"),true);
  assert.equal(match("Whole milk 500ml","food"),true);
  assert.equal(match("Cooked rice meal","meals"),true);
});

test("other categories and explicit appliance labels remain discoverable", () => {
  for (const title of ["TCL 75P6K 75-inch 4K HDR LED Google TV","TCL 85P7K 85-inch 4K QLED Google TV"]) {
    assert.equal(match(title,"tvs"),true);
    assert.equal(match(title,"electronics"),true);
    assert.equal(match(title,"appliances"),false);
  }
  assert.equal(match("Wooden sofa","home"),true);
  assert.equal(match("Wooden sofa","furniture"),true);
  assert.equal(match("Model 123","appliances","Small Kitchen Appliances"),true);
  assert.equal(match("Model 123","home","Small Kitchen Appliances"),true);
  assert.equal(predicate({title:"Any product"},undefined),true);
});

test("new category data and script use fresh versions and service worker parity", () => {
  assert.match(script,/marketplace-categories\.json\?v=20261226-appliance-coverage/);
  const url=source("../index.html").match(/\/scripts\/price-marketplace\.js\?v=[^" ]+/)?.[0];
  assert.ok(url);
  assert.ok(source("../index.html").includes(url));
  assert.ok(source("../sw.js").includes(url));
});
