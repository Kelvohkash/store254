import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = path => readFileSync(new URL(path, import.meta.url), "utf8");
const css = source("../styles/price-marketplace.css");
const script = source("../scripts/price-marketplace.js");
const detail = source("../src/comparison-page.ts");

test("every product card uses the same fixed-size, uncropped image frame", () => {
  const rule = css.match(/\.product-media img\{([^}]+)\}/)?.[1];
  assert.ok(rule);
  assert.match(rule, /object-fit:contain/);
  assert.match(rule, /object-position:center/);
  assert.match(rule, /position:absolute;inset:0/);
  assert.doesNotMatch(rule, /object-fit:cover/);
  assert.match(css, /\.product-media\{[^}]*aspect-ratio:16\/10/);
  assert.doesNotMatch(script, /is-portrait/);
});

test("the gallery shows whole images without clipping on hover", () => {
  assert.match(detail, /\.cmp-stage img\{[^}]*object-fit:contain/);
  assert.doesNotMatch(detail, /\.cmp-stage:hover img\{[^}]*transform:scale/);
  assert.match(detail, /aria-label="Open full-size product photo"/);
});

test("homepage and service worker reference the same new image-fit assets", () => {
  const home = source("../index.html"), sw = source("../sw.js");
  for (const name of ["styles/price-marketplace.css", "scripts/price-marketplace.js"]) {
    const url = home.match(new RegExp("/" + name.replace(".", "\\.") + "\\?v=[^\"]+"))?.[0];
    assert.ok(url);
    assert.ok(sw.includes(url));
  }
});

test("photo loading is distinct from failed and missing photos, including cached images", async () => {
  const { runInNewContext } = await import("node:vm");
  const makeCardSource = script.slice(script.indexOf(" function makeCard("), script.indexOf(" function render(){"));
  let cache = "pending";
  const el = (tag, text="", cls="") => {
    const n = {tag,textContent:text,className:cls,children:[],dataset:{},events:{},hidden:false,
      append(...items){this.children.push(...items)},setAttribute(k,v){this[k]=v},
      addEventListener(k,fn){this.events[k]=fn}};
    if(tag==="img") Object.defineProperty(n,"src",{get(){return this._src},set(v){
      this._src=v;this.complete=cache!=="pending";this.naturalWidth=cache==="ready"?100:0;
    }});
    return n;
  };
  const makeCard=runInNewContext(makeCardSource+"\nmakeCard",{
    el,window:{},location:{origin:"https://store254.co.ke"},scopedUrl:()=>"/compare/item",
    imageFor:p=>p.imageUrl||"https://store254.co.ke/",safeUrl:p=>p,productCategory:()=>"Product",
    money:String,state:{},document:{createTextNode:String}
  });
  function media(imageUrl){return makeCard({product:{title:"Product fixture",imageUrl},count:1,min:99},0).children[0]}
  let frame=media("https://example.com/real.png");
  assert.equal(frame.dataset.photoState,"loading");
  assert.equal(frame.children[1].children[1].textContent,"Loading photo…");
  const img=frame.children[0];img.naturalWidth=200;img.events.load();
  assert.equal(frame.dataset.photoState,"ready");assert.equal(frame.children[1].hidden,true);
  frame=media("https://example.com/broken.png");frame.children[0].events.error();
  assert.equal(frame.dataset.photoState,"failed");assert.equal(frame.children[1].children[1].textContent,"Photo couldn’t load");
  frame=media("");assert.equal(frame.dataset.photoState,"missing");assert.equal(frame.children[0].children[1].textContent,"No photo yet");
  cache="ready";frame=media("https://example.com/cached.png");assert.equal(frame.dataset.photoState,"ready");
  cache="broken";frame=media("https://example.com/cached-error.png");assert.equal(frame.dataset.photoState,"failed");
  assert.match(detail,/mainImg\?\.complete/);
  assert.match(detail,/mainImg\.naturalWidth > 0/);
  assert.match(detail,/setPhotoState\("loading"\);\s*mainImg\.src/);
  assert.match(detail,/galleryStage\?\.dataset\.photoState !== "ready"/);
});

test("marketplace and detail use consistent modern font with swap", () => {
  const home=source("../index.html");
  assert.match(home,/family=DM\+Sans[^"]*display=swap/);
  assert.match(css,/font:15px\/1\.55 "DM Sans",system-ui/);
  assert.match(detail,/--heading:var\(--font\)/);
  assert.match(css,/\.product-price\{[^}]*font-variant-numeric:tabular-nums/);
});

test("initial crawlable cards have fixed photo frames before the full catalog arrives", () => {
  const worker=source("../src/worker.ts");
  assert.match(worker,/data-initial-photo data-photo-state=/);
  assert.match(worker,/knownPhoto \? "loading" : "checking"/);
  assert.match(worker,/product-photo-label.*Loading photo…/);
  assert.doesNotMatch(worker,/Checking photo…/);
  assert.match(script,/hydrateInitialPhotos\(\);void fetchCategories\(\);void fetchCatalog\(\)/);
  assert.match(script,/img\.complete\)setPhotoState\(img\.naturalWidth>0\?"ready":"failed"\)/);
  assert.match(script,/Photo preview unavailable/);
});
