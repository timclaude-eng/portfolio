// Run with: node --test
const test = require("node:test");
const assert = require("node:assert/strict");
const { toCsv, handle } = require("./shopify.js");

const draft = { title: "White linen shirt", description: "A linen shirt.", details: ["Fabric: Linen"] };
const rows = (csv) => csv.trim().split("\r\n");

test("one size and colour makes one draft product", () => {
  const r = rows(toCsv(draft, { sizes: "M", colours: "White", price: "450", brand: "Uniqlo" }));
  assert.equal(r.length, 2);
  assert.equal(r[1], "White linen shirt,white-linen-shirt,<p>A linen shirt.</p><ul><li>Fabric: Linen</li></ul>,Uniqlo,false,draft,Size,M,Colour,White,450.00");
});
test("every size and colour gets a row, laid out like Shopify's sample", () => {
  const r = rows(toCsv(draft, { sizes: "M, L", colours: "White; navy", price: "20" }));
  assert.equal(r.length, 5);
  assert.deepEqual(r.slice(2), [
    ",white-linen-shirt,,,,,,M,,navy,20.00", ",white-linen-shirt,,,,,,L,,White,20.00", ",white-linen-shirt,,,,,,L,,navy,20.00"]);
});
test("only colours, repeated choices and no choices", () => {
  assert.equal(rows(toCsv(draft, { colours: "White, white," })).length, 2);
  assert.equal(rows(toCsv(draft, { colours: "White" }))[1].endsWith("Colour,White,,,"), true);
  assert.equal(rows(toCsv(draft, {}))[1].endsWith("Title,Default Title,,,"), true);
});
test("commas, quotes and HTML are made safe", () => {
  const csv = toCsv({ title: 'Shirt, "new"', description: "1 < 2 & <b>x</b>", details: [] }, {});
  assert.equal(csv.includes('"Shirt, ""new"""'), true);
  assert.equal(csv.includes("<p>1 &lt; 2 &amp; &lt;b&gt;x&lt;/b&gt;</p>"), true);
  assert.equal(csv.includes("<ul>"), false);
});
test("a missing or invalid price stays blank", () => {
  for (const price of ["", "0", "-5", "abc"]) assert.equal(rows(toCsv(draft, { sizes: "M", price }))[1].endsWith("Size,M,,,"), true);
});
test("web addresses use only letters, numbers and dashes", () => {
  assert.equal(handle("Levi's Café Jacket – L"), "levis-cafe-jacket-l");
  assert.equal(handle("???"), "listing");
});
