import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const require = createRequire(import.meta.url);
const optimizer = require("../scripts/admin/media-optimizer.js");

test("getUploadPreset returns tailored dimensions and targets for logo, banner, and product", () => {
  const logo = optimizer.getUploadPreset("logo");
  assert.equal(logo.maxWidth, 320);
  assert.equal(logo.maxHeight, 320);

  const banner = optimizer.getUploadPreset("banner");
  assert.equal(banner.maxWidth, 1440);
  assert.equal(banner.maxHeight, 800);

  const product = optimizer.getUploadPreset("product");
  assert.equal(product.maxWidth, 720);
  assert.equal(product.maxHeight, 720);

  const fallback = optimizer.getUploadPreset("unknown");
  assert.deepEqual(fallback, product);
});

test("computeTargetDimensions preserves aspect ratio and never upscales smaller photos", () => {
  assert.deepEqual(
    optimizer.computeTargetDimensions(4000, 3000, 720, 720),
    { width: 720, height: 540, scaled: true }
  );

  assert.deepEqual(
    optimizer.computeTargetDimensions(2400, 3600, 720, 720),
    { width: 480, height: 720, scaled: true }
  );

  assert.deepEqual(
    optimizer.computeTargetDimensions(3840, 2160, 1440, 800),
    { width: 1422, height: 800, scaled: true }
  );

  assert.deepEqual(
    optimizer.computeTargetDimensions(640, 480, 720, 720),
    { width: 640, height: 480, scaled: false }
  );
});

test("buildOptimizedFilename normalizes extension to .webp safely", () => {
  assert.equal(optimizer.buildOptimizedFilename("IMG_20260412.JPG", "image/webp"), "IMG_20260412.webp");
  assert.equal(optimizer.buildOptimizedFilename("my product photo!!.png", "image/webp"), "my-product-photo.webp");
  assert.equal(optimizer.buildOptimizedFilename("logo.webp", "image/jpeg"), "logo.jpg");
});

test("shouldKeepOriginalFile avoids keeping oversized files and rejects disallowed source MIME types", () => {
  assert.equal(
    optimizer.shouldKeepOriginalFile({
      originalType: "image/webp",
      originalSize: 40000,
      candidateSize: 45000,
      scaled: false,
    }),
    true
  );

  // Scaled images should use the resized version
  assert.equal(
    optimizer.shouldKeepOriginalFile({
      originalType: "image/webp",
      originalSize: 40000,
      candidateSize: 45000,
      scaled: true,
    }),
    false
  );

  // Disallowed backend MIME (e.g. GIF/BMP decoded to static webp) must not keep original
  assert.equal(
    optimizer.shouldKeepOriginalFile({
      originalType: "image/gif",
      originalSize: 10000,
      candidateSize: 12000,
      scaled: false,
    }),
    false
  );
});

test("licensed card presentation keeps source bytes and rejects unrelated URLs", () => {
  const path = "/api/platform/comparisons/icecat-image/example-123/42-" + "a".repeat(64);
  assert.deepEqual(optimizer.licensedProductPresentation(path), {
    src: path, loading: "lazy", decoding: "async", fetchPriority: "low", referrerPolicy: "no-referrer",
  });
  assert.deepEqual(optimizer.licensedProductPresentation(path, true), {
    src: path, loading: "eager", decoding: "async", fetchPriority: "high", referrerPolicy: "no-referrer",
  });
  const friendly = "/api/platform/comparisons/icecat-image/example-123/example-123-photo-42";
  assert.equal(optimizer.licensedProductPresentation(friendly).src, friendly);
  assert.equal(optimizer.licensedProductPresentation(friendly + "?resize=200"), null);
  assert.equal(optimizer.licensedProductPresentation(path + "?resize=200"), null);
  assert.equal(optimizer.licensedProductPresentation("https://images.icecat.biz/test.jpg"), null);
  assert.equal(optimizer.licensedProductPresentation("/api/media/platform/own.jpg"), null);
});

test("marketplace keeps cards clear and puts one full licensed photo notice in the shared footer", () => {
  const source=readFileSync(new URL("../scripts/price-marketplace.js",import.meta.url),"utf8");
  const makeCardSource=source.slice(source.indexOf(" function makeCard("),source.indexOf(" function render(){"));
  const el=(tag,txt="")=>({tag,textContent:txt,dataset:{},children:[],append(...items){this.children.push(...items);},
    setAttribute(name,value){this[name]=value;},addEventListener(){}});
  const path="/api/platform/comparisons/icecat-image/example-123/example-123-photo-42";
  const attribution="Database Right data-sheet 2026 Icecat. All rights reserved.";
  const makeCard=runInNewContext(makeCardSource+"\nmakeCard",{el,window:{StoreMediaOptimizer:optimizer},
    location:{origin:"https://store254.co.ke"},scopedUrl:()=>"/compare/item",imageFor:()=>"https://store254.co.ke/",
    safeUrl:(p)=>p,productCategory:()=>"Product",money:String,state:{},
    document:{createTextNode:String}});
  const card=makeCard({product:{title:"Product fixture",icecatCard:{imageUrl:path,attribution}},count:1,min:99},0);
  const [media,body]=card.children;
  assert.equal(media.children[0].src,path);
  assert.equal(media.children[0].fetchPriority,"high");
  assert.equal(body.children[1].tag,"h3");
  assert.equal(body.children.at(-1).textContent,"Compare sellers");
  assert.equal(body.children.some(n=>n.tag==="footer"),false);
  assert.equal(media.children[0]["aria-describedby"],"icecat-credit");
  const page=readFileSync(new URL("../index.html",import.meta.url),"utf8");
  assert.equal((page.match(/id="icecat-credit"/g)||[]).length,1);
  assert.ok(page.slice(page.indexOf('<footer class="shell footer">')).includes(attribution));
  assert.ok(page.includes("Supplied as is, without warranty."));
  assert.ok(page.includes("https://iceclog.com/open-content-license/"));
  assert.ok(page.includes("https://iceclog.com/open-icecat-fair-use-policy/"));
});

test("formatImageBytes formats B, KB, and MB cleanly", () => {
  assert.equal(optimizer.formatImageBytes(512), "512 B");
  assert.equal(optimizer.formatImageBytes(65536), "64 KB");
  assert.equal(optimizer.formatImageBytes(2.5 * 1024 * 1024), "2.5 MB");
});
