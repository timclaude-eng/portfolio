// Run with: node --test
const test = require("node:test");
const assert = require("node:assert/strict");
const { check, measurementWarnings, buildPrompt } = require("./checks.js");

const full = {
  type: "top", item: "Linen shirt", chest: "52", length: "70", fabric: "Linen", fit: "Loose",
  colours: "White", sizes: "M", condition: "used", flaws: "Small mark on the cuff", delivery: "2-3 days", returns: "Within 7 days",
};
const missing = (l) => check(l).filter((c) => !c.ok).map((c) => c.id);

test("an empty listing fails all six checks", () => assert.equal(missing({}).length, 6));
test("a full listing passes every check", () => assert.deepEqual(missing(full), []));
test("a size letter alone is not a measurement", () => assert.deepEqual(missing({ ...full, chest: "", length: "" }), ["measurements"]));
test("zero, negative and text measurements fail", () => {
  for (const chest of ["0", "-5", "wide"]) assert.deepEqual(missing({ ...full, chest }), ["measurements"]);
});
test("the 8 x 5 cm shirt gets two warnings but still passes the check", () => {
  const tiny = { ...full, chest: "8", length: "5" };
  assert.deepEqual(measurementWarnings(tiny).map((w) => w.key), ["chest", "length"]);
  assert.deepEqual(missing(tiny), []);
});
test("normal, blank and limit sizes give no warning", () => {
  assert.deepEqual(measurementWarnings(full), []);
  assert.deepEqual(measurementWarnings({ type: "top" }), []);
  assert.deepEqual(measurementWarnings({ ...full, chest: "30", length: "130" }), []);
});
test("measuring all the way around gets a warning", () => {
  assert.equal(measurementWarnings({ ...full, chest: "104" })[0].text.includes("not all the way around"), true);
});
test("limits depend on the type, and hidden boxes are ignored", () => {
  assert.equal(measurementWarnings({ type: "dress", length: "50" }).length, 1);
  assert.equal(measurementWarnings({ type: "top", length: "50", waist: "5" }).length, 0);
});
test("each clothing type needs its own measurements", () => {
  assert.deepEqual(missing({ ...full, type: "bottom" }), ["measurements"]);
  assert.deepEqual(missing({ ...full, type: "bottom", waist: "38" }), []);
});
test("used items must mention flaws, new ones need not", () => {
  assert.deepEqual(missing({ ...full, flaws: " " }), ["condition"]);
  assert.deepEqual(missing({ ...full, condition: "new", flaws: "" }), []);
});
test("the prompt includes facts and names what is missing", () => {
  const p = buildPrompt({ ...full, fabric: "" });
  assert.equal(p.includes("Chest, armpit to armpit: 52 cm"), true);
  assert.equal(p.includes("missing or incomplete: fabric."), true);
  assert.equal(p.includes("Fabric:"), false);
});
test("the prompt leaves out old answers that no longer apply", () => {
  assert.equal(buildPrompt({ ...full, condition: "new" }).includes("Small mark"), false);
  assert.equal(buildPrompt({ ...full, waist: "38" }).includes("Waist"), false);
});
