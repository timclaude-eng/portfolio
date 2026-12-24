// Run with: node --test
const test = require("node:test");
const assert = require("node:assert/strict");
const S = require("./stock.js");

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.UTC(2026, 0, 31);
const shop = (quantity = 10, at = NOW - 14 * DAY) => S.addProduct(S.empty(), { name: "Shirt", quantity, reorderAt: 3 }, at);
const quantity = (s) => s.products[0].quantity;
const fails = (f, part) => { let m = ""; try { f(); } catch (e) { m = e.message; } assert.equal(m.includes(part), true); };

test("sold, received and counted change the stock", () => {
  let s = S.record(shop(), { productId: 1, type: "sold", amount: "4" });
  assert.equal(quantity(s), 6);
  s = S.record(s, { productId: 1, type: "received", amount: "10" });
  assert.equal(quantity(s), 16);
  s = S.record(s, { productId: 1, type: "counted", amount: "15" });
  assert.equal(quantity(s), 15);
  assert.equal(s.history[3].change, -1);
});
test("you can't sell more than you have", () => {
  fails(() => S.record(shop(2), { productId: 1, type: "sold", amount: "3" }), "You only have 2");
  assert.equal(quantity(S.record(shop(2), { productId: 1, type: "sold", amount: "2" })), 0);
});
test("only whole numbers are accepted", () => {
  for (const amount of ["", " ", "0", "-1", "1.5", "abc"]) fails(() => S.record(shop(), { productId: 1, type: "sold", amount }), "whole number");
  assert.equal(quantity(S.record(shop(), { productId: 1, type: "counted", amount: "0" })), 0);
});
test("product names are required and can't repeat", () => {
  fails(() => S.addProduct(S.empty(), { name: " ", quantity: 1, reorderAt: 1 }), "Enter a product name");
  fails(() => S.addProduct(shop(), { name: " SHIRT ", quantity: 1, reorderAt: 1 }), "already in your list");
});
test("a product's name and reorder level can be changed and undone", () => {
  let s = S.addProduct(shop(5), { name: "Hat", quantity: 1, reorderAt: 1 }, NOW);
  s = S.editProduct(s, 1, { name: " Linen shirt ", reorderAt: "6" }, NOW);
  assert.deepEqual([s.products[0].name, s.products[0].reorderAt, s.products[0].quantity], ["Linen shirt", 6, 5]);
  assert.equal(S.summary(s, NOW).find((p) => p.id === 1).status, "low");
  assert.equal(S.editProduct(s, 1, { name: "LINEN shirt", reorderAt: 6 }, NOW).products[0].name, "LINEN shirt");
  assert.equal(S.editProduct(s, 1, { name: "Linen shirt", reorderAt: 6 }, NOW), s);
  fails(() => S.editProduct(s, 1, { name: "hat", reorderAt: 6 }), "already in your list");
  fails(() => S.editProduct(s, 1, { name: "Shirt", reorderAt: "" }), "whole number");
  s = S.undo(s);
  assert.deepEqual([s.products[0].name, s.products[0].reorderAt], ["Shirt", 3]);
});
test("undo steps back through every kind of change", () => {
  let s = S.record(shop(), { productId: 1, type: "counted", amount: "4" });
  s = S.removeProduct(s, 1);
  assert.equal(s.products.length, 0);
  s = S.undo(s);
  assert.equal(quantity(s), 4);
  s = S.undo(s);
  assert.equal(quantity(s), 10);
  s = S.undo(s);
  assert.equal(s.products.length, 0);
  assert.equal(S.undo(s).history.length, 0);
});
test("status is out, low or ok", () => {
  const status = (n) => S.summary(shop(n), NOW)[0].status;
  assert.deepEqual([0, 3, 4].map(status), ["out", "low", "ok"]);
});
test("days left uses recent sales, not deliveries or old sales", () => {
  let s = S.record(shop(40, NOW - 30 * DAY), { productId: 1, type: "sold", amount: 10 }, NOW - 20 * DAY);
  s = S.record(s, { productId: 1, type: "sold", amount: 14 }, NOW - 5 * DAY);
  s = S.record(s, { productId: 1, type: "received", amount: 4 }, NOW - DAY);
  assert.equal(S.summary(s, NOW)[0].daysLeft, 20);
});
test("days left stays blank without a week of records or any sales", () => {
  const recent = S.record(shop(10, NOW - 2 * DAY), { productId: 1, type: "sold", amount: 2 }, NOW - DAY);
  assert.equal(S.summary(recent, NOW)[0].daysLeft, null);
  assert.equal(S.summary(shop(), NOW)[0].daysLeft, null);
});
test("the spreadsheet file is safe to open", () => {
  const s = S.addProduct(S.empty(), { name: '=1+1 "x"', quantity: 0, reorderAt: 1 }, NOW);
  assert.equal(S.toCsv(s, NOW).split("\r\n")[1], '"\'=1+1 ""x""","0","1","Out of stock",""');
});
test("the sample loads with something to reorder", () => {
  const list = S.summary(S.sample(NOW), NOW);
  assert.equal(list.length, 5);
  assert.equal(list.some((p) => p.status === "low"), true);
  assert.equal(list.every((p) => p.quantity >= 0), true);
});
