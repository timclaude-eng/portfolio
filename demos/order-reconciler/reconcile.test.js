// Run with: node --test
const test = require("node:test");
const assert = require("node:assert/strict");
const { parseCsv, readOrders, readEvents, reconcile } = require("./reconcile.js");
const sample = require("./sample-data.js");

const run = (o, e) => reconcile(readOrders(o), readEvents(e));

test("sample: 87 reported conversions hide 19 missing orders", () => {
  const r = run(sample.orders, sample.events);
  assert.equal(r.orders, 100);
  assert.equal(r.reported, 87);
  assert.equal(r.missing, 19);
  assert.equal(r.extraConversions, 5);
  assert.equal(r.unmatched.length, 1);
  assert.equal(r.wrongValue, 3);
  assert.equal(r.reported, r.orders - r.missing + r.extraConversions + r.unmatched.length);
});

test("sample: flags declined consent and PayPal", () => {
  const p = run(sample.orders, sample.events).patterns;
  assert.deepEqual(p.map((g) => [g.value, g.missing, g.total]), [["declined", 8, 8], ["PayPal", 11, 20]]);
});

test("same event ID counts once, different IDs count twice", () => {
  assert.equal(run("order_id\n1", "order_id,event_id\n1,a\n1,a").results[0].status, "tracked");
  assert.equal(run("order_id\n1", "order_id,event_id\n1,a\n1,b").results[0].status, "duplicate");
});

test("events without an ID each count", () => {
  assert.equal(run("order_id\n1", "order_id\n1\n1").extraConversions, 1);
});

test("one event ID reused across orders does not merge them", () => {
  const r = run("order_id\n1\n2", "order_id,event_id\n1,a\n2,a");
  assert.equal(r.missing, 0);
  assert.equal(r.reported, 2);
});

test("Shopify export: line item rows collapse and # is ignored", () => {
  const orders = readOrders('Name,Total,Currency,Payment Method\n#1001,50.00,USD,PayPal\n#1001,,,\n');
  assert.equal(orders.length, 1);
  assert.equal(orders[0].id, "1001");
  assert.equal(orders[0].total, 50);
});

test("CSV: quotes, commas, line breaks, CRLF and BOM", () => {
  const { headers, rows } = parseCsv('\uFEFFa,b\r\n"x, ""y""","1\n2"\r\n');
  assert.deepEqual(headers, ["a", "b"]);
  assert.deepEqual(rows, [['x, "y"', "1\n2"]]);
});

test("a missing column gives a clear error", () => {
  assert.throws(() => readOrders("foo\n1"), /orders file needs a column/);
});
