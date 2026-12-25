// Run with: node --test
const test = require("node:test");
const assert = require("node:assert/strict");
const Sales = require("./sales.js");

const read = (lines, options) => Sales.read(lines.join("\n"), options);
const head = "Date,Product,Quantity,Price,Cost";
const near = (a, b) => assert.equal(Math.abs(a - b) < 1e-9, true);

test("sales, units and profit add up", () => {
  const { sales } = read([head, "2026-01-01,Tote,2,10,4", "2026-01-02,Hat,1,20,25"]);
  const { total, products } = Sales.report(sales);
  assert.deepEqual([total.sales, total.units, total.profit], [40, 3, 7]);
  assert.deepEqual(products.map((p) => [p.name, p.sales, p.profit, p.margin]), [["Tote", 20, 12, 0.6], ["Hat", 20, -5, -0.25]]);
});
test("a return takes sales and profit back off", () => {
  const { total } = Sales.report(read([head, "2026-01-01,Tote,2,10,4", "2026-01-02,Tote,-1,10,4"]).sales);
  assert.deepEqual([total.sales, total.units, total.profit], [10, 1, 6]);
});
test("Shopify's order export can be read", () => {
  const r = read(["Name,Total,Created at,Lineitem quantity,Lineitem name,Lineitem price,Currency",
    '#1,50.00,2026-01-05 23:30:00 -0800,2,"Tote, large",10.00,USD', '#1,,2026-01-05 23:30:00 -0800,1,Hat,30.00,USD']);
  assert.deepEqual(r.sales.map((s) => [Sales.isoDate(s.day), s.product, s.revenue]), [["2026-01-05", "Tote, large", 20], ["2026-01-05", "Hat", 30]]);
  assert.equal(r.currency, "USD");
});
test("money symbols, thousands and European files are read", () => {
  const r = read([head, '2026-01-01,Coat,1,"£1,234.50",£600']);
  assert.deepEqual([r.sales[0].revenue, r.sales[0].cost, r.symbol], [1234.5, 600, "£"]);
  assert.equal(read(["Date;Product;Price", "01.02.2026;Coat;1.234,50"]).sales[0].revenue, 1234.5);
});
test("rows that can't be read are listed with their line and reason", () => {
  const r = read([head, "2026-01-01,Tote,1,10,4", "", "soon,Tote,1,10,4", '2026-01-01,Tote,1,"12,50",4', "2026-02-30,Tote,1,10,4", "2026-01-01,,1,10,4", "2026-01-01,Tote,x,10,4", "2026-01-01,Tote,1,10,free"]);
  assert.equal(r.sales.length, 1);
  assert.deepEqual(r.skipped.map((s) => s.line), [4, 5, 6, 7, 8, 9]);
  assert.equal(r.skipped[0].reason, 'can\'t read the date "soon"');
});
test("line numbers stay right after a line break inside quotes", () => {
  const r = Sales.read(`${head}\r\n2026-01-01,"Tote\r\nlarge",1,10,4\r\nbad,Tote,1,10,4\r\n`);
  assert.deepEqual(r.skipped.map((s) => s.line), [4]);
});
test("day and month order is worked out, and flagged when it can't be", () => {
  const order = (...dates) => read([head, ...dates.map((d) => `${d},Tote,1,10,4`)], {});
  assert.equal(order("03/04/2026", "25/04/2026").dateOrder, "day first");
  const us = order("03/04/2026", "04/25/2026");
  assert.deepEqual([us.dateOrder, Sales.isoDate(us.sales[0].day)], ["month first", "2026-03-04"]);
  assert.equal(order("03/04/2026").dateOrder, "unsure");
  assert.equal(Sales.isoDate(read([head, "03/04/2026,Tote,1,10,4"], { monthFirst: true }).sales[0].day), "2026-03-04");
  assert.equal(order("2026-04-03").dateOrder, "clear");
});
test("wrong files get a useful message", () => {
  const message = (...lines) => { try { read(lines); return "no error"; } catch (e) { return e.message; } };
  assert.equal(message(""), "This file is empty.");
  assert.equal(message("Name,Email", "Ann,a@example.com"), "This file needs a column called date and one called product and one called price. Its first row has: Name, Email.");
  assert.equal(message("Date,Product,Price,Currency", "2026-01-01,Tote,1,GBP", "2026-01-01,Tote,1,USD").startsWith("This file mixes currencies (GBP, USD)"), true);
  assert.equal(message(head), "None of the rows could be read. The file only has column names.");
});
test("missing costs never look like pure profit", () => {
  const { total, products } = Sales.report(read([head, "2026-01-01,Tote,1,10,4", "2026-01-01,Hat,1,30,"]).sales);
  assert.deepEqual([total.sales, total.profit, total.covered], [40, 6, 10]);
  assert.deepEqual(products.map((p) => p.profit), [null, 6]);
});
test("periods compare only when the file covers both", () => {
  const rows = Array.from({ length: 14 }, (_, i) => `2026-01-${String(i + 1).padStart(2, "0")},Tote,1,${i < 7 ? 10 : 15},4`);
  const { sales } = read([head, ...rows]);
  const week = Sales.report(sales, 7);
  assert.deepEqual([week.total.sales, week.previous.sales, Sales.growth(105, 70)], [105, 70, 0.5]);
  assert.equal(Sales.report(sales, 8).previous, null);
  assert.equal(Sales.report(sales).previous, null);
  assert.equal(Sales.growth(5, 0), null);
});
test("the bars and products always add up to the total", () => {
  const { sales } = Sales.read(Sales.sampleCsv());
  for (const days of [7, 28, undefined]) {
    const r = Sales.report(sales, days);
    near(r.bars.reduce((n, b) => n + b.sales, 0), r.total.sales);
    near(r.products.reduce((n, p) => n + p.sales, 0), r.total.sales);
  }
  assert.equal(Sales.report(sales).bars.length, 12);
});
test("a long file uses wider bars, and only the first can be short", () => {
  const { bars, barDays } = Sales.report(read([head, "2026-01-01,Tote,1,10,4", "2026-03-31,Tote,1,10,4"]).sales);
  assert.deepEqual([barDays, bars.length, bars[0].to - bars[0].from + 1, bars[1].to - bars[1].from + 1], [7, 13, 6, 7]);
  assert.deepEqual([bars[0].sales, bars[12].sales], [10, 10]);
});
test("weekday averages count days with no sales", () => {
  // 5 January 2026 is a Monday. Fifteen days hold three Mondays.
  const { weekdays } = Sales.report(read([head, "2026-01-05,Tote,3,10,4", "2026-01-19,Tote,3,10,4"]).sales);
  assert.deepEqual([weekdays[0].name, weekdays[0].average, weekdays[1].average], ["Monday", 20, 0]);
});
test("products that stopped selling are found, and returns don't count as sales", () => {
  const { quiet } = Sales.report(read([head, "2026-01-01,Belt,1,10,4", "2026-01-20,Belt,-1,10,4", "2026-01-20,Tote,1,10,4", "2026-01-10,TOTE,1,10,4"]).sales, 7);
  assert.deepEqual(quiet, [{ name: "Belt", days: 19 }]);
});
