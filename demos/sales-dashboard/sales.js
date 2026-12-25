// Reads a sales file and works out the numbers. No page code here, so it can be tested alone.
// Dates are whole day numbers (days since 1 January 1970), so time zones and clock changes can't shift a sale.
(function (root) {
  "use strict";

  // Accepted column names, lowercase. Covers Shopify's order export and simple till exports.
  const COLUMNS = {
    date: ["date", "created at", "sold at", "order date", "day"],
    product: ["product", "lineitem name", "item", "product name", "product title"],
    quantity: ["quantity", "lineitem quantity", "qty", "units"],
    price: ["price", "lineitem price", "unit price"],
    total: ["line total", "sales", "amount", "revenue", "total"],
    cost: ["cost", "unit cost", "cost per item"],
    currency: ["currency"],
  };
  const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
  const QUIET_DAYS = 14; // a product with no sales for this long is worth a look

  function parseCsv(text) {
    const src = text.replace(/^\uFEFF/, "");
    const firstLine = src.slice(0, src.search(/[\r\n]|$/));
    const mark = [",", ";", "\t"].reduce((best, m) => (firstLine.split(m).length > firstLine.split(best).length ? m : best));
    const rows = [];
    let row = [], cell = "", quoted = false, line = 1, start = 1;
    const endRow = () => { row.push(cell); if (row.some((v) => v.trim())) rows.push({ line: start, cells: row }); row = []; cell = ""; };
    for (let i = 0; i < src.length; i++) {
      const c = src[i];
      if (c === "\n" || (c === "\r" && src[i + 1] !== "\n")) line++;
      if (quoted) {
        if (c === '"' && src[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') quoted = false; else cell += c;
      } else if (c === '"') quoted = true;
      else if (c === mark) { row.push(cell); cell = ""; }
      else if (c === "\n") { endRow(); start = line; }
      else if (c === "\r") { if (src[i + 1] !== "\n") { endRow(); start = line; } }
      else cell += c;
    }
    endRow();
    return { rows, decimalComma: mark === ";" };
  }

  // Returns null for anything unclear, such as "12,50" in a file that uses commas between columns.
  function toNumber(text, decimalComma) {
    let t = text.replace(/[\s\u00a0£$€¥₱₹]/g, "");
    if (decimalComma && /,\d{1,2}$/.test(t)) t = t.replace(/\./g, "").replace(",", ".");
    else if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(t)) t = t.replace(/,/g, "");
    return /^-?(\d+\.?\d*|\.\d+)$/.test(t) ? Number(t) : null;
  }

  function dayNumber(y, m, d) {
    const date = new Date(Date.UTC(y, m - 1, d));
    return y > 1970 && date.getUTCMonth() === m - 1 && date.getUTCDate() === d ? date.getTime() / 86400000 : null;
  }
  const isoDate = (day) => new Date(day * 86400000).toISOString().slice(0, 10);
  const weekday = (day) => (day + 3) % 7; // 0 is Monday

  const ISO = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?!\d)/;
  const SLASHED = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})(?!\d)/;

  // 03/04/2026 can be 3 April or March 4. One date with a number over 12 settles it for the whole file.
  function dateOrder(dates) {
    let day = false, month = false, slashed = false;
    for (const d of dates) {
      const m = d.match(SLASHED);
      if (!m) continue;
      slashed = true;
      if (Number(m[1]) > 12) day = true;
      if (Number(m[2]) > 12) month = true;
    }
    if (!slashed) return "clear";
    return day === month ? "unsure" : day ? "day first" : "month first";
  }
  function toDay(text, monthFirst) {
    let m = text.match(ISO);
    if (m) return dayNumber(+m[1], +m[2], +m[3]);
    m = text.match(SLASHED);
    if (!m) return null;
    return monthFirst ? dayNumber(+m[3], +m[1], +m[2]) : dayNumber(+m[3], +m[2], +m[1]);
  }

  // Rows that can't be read are listed with a reason, never guessed or silently dropped.
  function read(text, { monthFirst } = {}) {
    const { rows, decimalComma } = parseCsv(text);
    if (!rows.length) throw new Error("This file is empty.");
    const headers = rows[0].cells.map((h) => h.trim().toLowerCase());
    const at = {};
    for (const [key, names] of Object.entries(COLUMNS)) at[key] = headers.indexOf(names.find((n) => headers.includes(n)));
    const missing = [["date", "date"], ["product", "product"]].filter(([k]) => at[k] < 0).map(([, n]) => n);
    if (at.price < 0 && at.total < 0) missing.push("price");
    if (missing.length) throw new Error(`This file needs a column called ${missing.join(" and one called ")}. Its first row has: ${rows[0].cells.map((h) => h.trim()).filter(Boolean).slice(0, 8).join(", ") || "nothing"}.`);

    const body = rows.slice(1).map(({ line, cells }) => ({ line, get: (key) => (at[key] < 0 ? "" : (cells[at[key]] || "").trim()) }));
    const currencies = new Set(body.map((r) => r.get("currency").toUpperCase()).filter(Boolean));
    if (currencies.size > 1) throw new Error(`This file mixes currencies (${[...currencies].slice(0, 4).join(", ")}). Use a file with one currency.`);
    const money = at.price >= 0 ? "price" : "total";
    const symbol = body.map((r) => (r.get(money).match(/[£$€¥₱₹]/) || [])[0]).find(Boolean) || "";

    const order = dateOrder(body.map((r) => r.get("date")));
    const useMonthFirst = order === "month first" || (order === "unsure" && Boolean(monthFirst));
    const sales = [], skipped = [], names = new Map();
    for (const r of body) {
      const skip = (reason) => skipped.push({ line: r.line, reason });
      const product = r.get("product");
      if (!product) { skip("no product name"); continue; }
      const day = toDay(r.get("date"), useMonthFirst);
      if (day === null) { skip(`can't read the date "${r.get("date")}"`); continue; }
      const quantity = at.quantity < 0 ? 1 : toNumber(r.get("quantity"), decimalComma);
      if (quantity === null) { skip(`can't read the quantity "${r.get("quantity")}"`); continue; }
      const amount = toNumber(r.get(money), decimalComma);
      if (amount === null) { skip(`can't read the ${money} "${r.get(money)}"`); continue; }
      const cost = toNumber(r.get("cost"), decimalComma);
      if (cost === null && r.get("cost")) { skip(`can't read the cost "${r.get("cost")}"`); continue; }
      const key = product.toLowerCase();
      if (!names.has(key)) names.set(key, product); // "Linen Shirt" and "linen shirt" are one product
      const revenue = money === "price" ? amount * quantity : amount;
      sales.push({ day, product: names.get(key), quantity, revenue, cost: cost === null ? null : cost * quantity });
    }
    if (!sales.length) throw new Error(`None of the rows could be read. ${skipped.length ? `Line ${skipped[0].line}: ${skipped[0].reason}.` : "The file only has column names."}`);
    return { sales, skipped, dateOrder: order, currency: [...currencies][0] || "", symbol };
  }

  // Profit only counts sales with a known cost. "covered" is the sales value those rows make up.
  function add(sum, s) {
    sum.sales += s.revenue;
    sum.units += s.quantity;
    if (s.cost !== null) { sum.profit += s.revenue - s.cost; sum.covered += s.revenue; sum.costed++; }
    sum.rows++;
    return sum;
  }
  const zero = () => ({ sales: 0, units: 0, profit: 0, covered: 0, costed: 0, rows: 0 });
  const span = (sales) => sales.reduce((r, s) => ({ first: Math.min(r.first, s.day), last: Math.max(r.last, s.day) }), { first: Infinity, last: -Infinity });

  // "days" is how many days to look at, ending on the last day in the file. Leave it out for everything.
  function report(sales, days) {
    const { first, last } = span(sales);
    const from = days ? last - days + 1 : first;
    const length = last - from + 1;
    const current = sales.filter((s) => s.day >= from);
    const total = current.reduce(add, zero());
    // Only compare when the file covers the whole earlier period, or growth would look bigger than it was.
    const previous = days && first <= from - days ? sales.filter((s) => s.day >= from - days && s.day < from).reduce(add, zero()) : null;

    const size = length <= 62 ? 1 : length <= 434 ? 7 : 28; // days per bar
    const bars = Array.from({ length: Math.ceil(length / size) }, (_, i) => ({ to: last - i * size, from: Math.max(from, last - i * size - size + 1), sales: 0 })).reverse();
    const byDay = Array(7).fill(0);
    const products = new Map();
    for (const s of current) {
      bars[bars.length - 1 - Math.floor((last - s.day) / size)].sales += s.revenue;
      byDay[weekday(s.day)] += s.revenue;
      if (!products.has(s.product)) products.set(s.product, { name: s.product, ...zero() });
      add(products.get(s.product), s);
    }
    const counts = Array(7).fill(0);
    for (let i = 0; i < 7; i++) counts[weekday(from + i)] = Math.floor((length - 1 - i) / 7) + 1;

    const lastSold = new Map();
    for (const s of sales) if (s.quantity > 0) lastSold.set(s.product, Math.max(lastSold.get(s.product) ?? -Infinity, s.day));
    return {
      from, to: last, length, total, previous, barDays: size, bars,
      products: [...products.values()].map((p) => ({
        ...p, profit: p.costed === p.rows ? p.profit : null,
        margin: p.costed === p.rows && p.sales > 0 ? p.profit / p.sales : null,
      })).sort((a, b) => b.sales - a.sales),
      // An average per day, because a period can hold five Mondays and four Sundays.
      weekdays: length < 14 ? null : byDay.map((sum, i) => ({ name: WEEKDAYS[i], average: sum / counts[i] })),
      quiet: [...lastSold].map(([name, day]) => ({ name, days: last - day })).filter((p) => p.days >= QUIET_DAYS).sort((a, b) => b.days - a.days),
    };
  }

  // Percent change, or null when there's nothing sensible to compare with.
  const growth = (now, before) => (before > 0 ? (now - before) / before : null);

  // Twelve weeks of invented sales, made as a file so the sample goes through the same reader as a real one.
  function sampleCsv() {
    let seed = 7;
    const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    // name, price, cost, usual sales a day, first and last day sold
    const items = [
      ["Linen shirt", 38, 15.5, 1.5, 0, 83], ["Denim jacket", 72, 41, 0.7, 0, 83], ["Canvas tote", 16, 5.2, 1.7, 0, 83],
      ["Cotton socks, 3 pack", 9, 3.1, 2.8, 0, 83], ["Wool beanie", 18, 7.4, 1.1, 0, 83],
      ["Phone case", 6, 7.5, 1.3, 40, 83], ["Leather belt", 29, 13, 0.4, 0, 57],
    ];
    const week = [0.7, 0.7, 0.8, 0.9, 1.2, 1.8, 1.1];
    const start = dayNumber(2026, 9, 28);
    const lines = ["Date,Product,Quantity,Price,Cost,Currency"];
    for (let i = 0; i < 84; i++) {
      for (const [name, price, cost, rate, first, last] of items) {
        if (i < first || i > last) continue;
        const sold = Math.floor(rate * week[weekday(start + i)] * (0.85 + i / 280) + random());
        if (sold) lines.push([isoDate(start + i), `"${name}"`, sold, price.toFixed(2), cost.toFixed(2), "GBP"].join(","));
      }
    }
    return lines.join("\r\n") + "\r\n";
  }

  const api = { read, report, span, growth, isoDate, sampleCsv };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Sales = api;
})(typeof window !== "undefined" ? window : globalThis);
