import assert from "node:assert/strict";
import { readFile, access } from "node:fs/promises";

const html = await readFile("public/index.html", "utf8");
const css = await readFile("public/assets/css/site.css", "utf8");
const js = await readFile("public/assets/js/site.js", "utf8");

assert.match(html, /<html lang="tr">/);
assert.match(html, /assets\/css\/site\.css/);
assert.match(html, /assets\/js\/site\.js/);
assert.match(html, /id="about"/);
assert.match(html, /id="how"/);
assert.match(html, /id="impact"/);
assert.match(html, /id="partners"/);
assert.match(html, /id="business"/);
assert.match(css, /@media\(max-width:680px\)/);
assert.match(css, /prefers-reduced-motion/);
assert.match(js, /const copy=\{tr:/);
assert.match(js, /en:/);
assert.match(js, /ru:/);
assert.match(js, /localStorage\.setItem\("temiz-site-language"/);
await access("public/index.html");
console.log("TEMİZ website smoke checks passed.");
