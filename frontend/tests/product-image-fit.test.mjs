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
