// Core logic only: no DOM and no network, so it runs in the browser and in Node tests.
(function (root) {
  "use strict";

  // Accepted column names, lowercase. Covers Shopify's order export and common event exports.
  const ORDER_COLUMNS = {
    id: ["order_id", "name", "order", "order id"],
    total: ["total", "value", "total_price"],
    currency: ["currency"],
    payment: ["payment method", "payment_method", "gateway"],
    consent: ["consent", "marketing_consent"],
  };
  const EVENT_COLUMNS = {
    orderId: ["order_id", "transaction_id", "order id"],
    eventId: ["event_id", "event id"],
    value: ["value", "total", "revenue"],
    currency: ["currency"],
    source: ["source", "event_source"],
  };

  function parseCsv(text) {
    const rows = [];
    let row = [], cell = "", quoted = false;
    const src = text.replace(/^\uFEFF/, "");
    for (let i = 0; i < src.length; i++) {
      const c = src[i];
      if (quoted) {
        if (c === '"' && src[i + 1] === '"') { cell += '"'; i++; }
        else if (c === '"') quoted = false;
        else cell += c;
      } else if (c === '"') quoted = true;
      else if (c === ",") { row.push(cell); cell = ""; }
      else if (c === "\n" || c === "\r") {
        if (c === "\r" && src[i + 1] === "\n") i++;
        row.push(cell); rows.push(row); row = []; cell = "";
      } else cell += c;
    }
    if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
    const filled = rows.filter((r) => r.some((v) => v.trim() !== ""));
    if (!filled.length) return { headers: [], rows: [] };
    return { headers: filled[0].map((h) => h.trim()), rows: filled.slice(1) };
  }

  function read(text, columns, required, label) {
    const { headers, rows } = parseCsv(text);
    const lower = headers.map((h) => h.toLowerCase());
    const at = {};
    for (const key of Object.keys(columns)) {
      const name = columns[key].find((n) => lower.includes(n));
      at[key] = name === undefined ? -1 : lower.indexOf(name);
    }
    for (const key of required) {
      if (at[key] === -1) {
        throw new Error(`The ${label} file needs a column named one of: ${columns[key].join(", ")}.`);
      }
    }
    return rows.map((r) => {
      const out = {};
      for (const key of Object.keys(columns)) out[key] = at[key] === -1 ? "" : (r[at[key]] || "").trim();
      return out;
    });
  }

  const cleanId = (id) => id.replace(/^#/, "").trim();
  const toNumber = (v) => (v === "" || !Number.isFinite(Number(v)) ? null : Number(v));

  function readOrders(text) {
    // Shopify writes one row per line item, with the total only on the first. Keep that row.
    const seen = new Map();
    for (const o of read(text, ORDER_COLUMNS, ["id"], "orders")) {
      const id = cleanId(o.id);
      if (id && !seen.has(id)) seen.set(id, { ...o, id, total: toNumber(o.total) });
    }
    return [...seen.values()];
  }

  function readEvents(text) {
    return read(text, EVENT_COLUMNS, ["orderId"], "events").map((e) => ({
      ...e, orderId: cleanId(e.orderId), value: toNumber(e.value),
    }));
  }

  function reconcile(orders, events) {
    // Rows sharing an order and event ID are one conversion: that is how a browser and a
    // server copy are meant to be deduplicated. Rows without an event ID each count.
    const conversions = new Map();
    events.forEach((e, i) => {
      const key = e.eventId ? JSON.stringify([e.orderId, e.eventId]) : `row-${i}`;
      if (!conversions.has(key)) conversions.set(key, { ...e, copies: 0 });
      conversions.get(key).copies++;
    });

    const byOrder = new Map();
    for (const c of conversions.values()) {
      if (!byOrder.has(c.orderId)) byOrder.set(c.orderId, []);
      byOrder.get(c.orderId).push(c);
    }

    const known = new Set(orders.map((o) => o.id));
    const results = orders.map((order) => {
      const found = byOrder.get(order.id) || [];
      const status = found.length === 0 ? "missing" : found.length > 1 ? "duplicate" : "tracked";
      const wrongValue = found.some((c) =>
        (order.total !== null && c.value !== null && Math.abs(order.total - c.value) > 0.01) ||
        (order.currency && c.currency && order.currency !== c.currency));
      return { order, conversions: found, status, wrongValue };
    });
    const unmatched = [...conversions.values()].filter((c) => !known.has(c.orderId));
    const count = (s) => results.filter((r) => r.status === s).length;

    return {
      results,
      unmatched,
      orders: orders.length,
      reported: conversions.size,
      missing: count("missing"),
      duplicateOrders: count("duplicate"),
      extraConversions: results.reduce((n, r) => n + Math.max(0, r.conversions.length - 1), 0),
      wrongValue: results.filter((r) => r.wrongValue).length,
      patterns: findPatterns(results),
    };
  }

  // Groups whose missing rate is at least twice the overall rate. A lead, not proof of cause.
  function findPatterns(results) {
    const missing = results.filter((r) => r.status === "missing").length;
    if (!missing) return [];
    const overall = missing / results.length;
    const out = [];
    for (const field of ["payment", "consent"]) {
      const groups = new Map();
      for (const r of results) {
        const value = r.order[field];
        if (!value) continue;
        const g = groups.get(value) || { field, value, total: 0, missing: 0 };
        g.total++;
        if (r.status === "missing") g.missing++;
        groups.set(value, g);
      }
      for (const g of groups.values()) {
        if (g.missing >= 3 && g.missing / g.total >= overall * 2) out.push(g);
      }
    }
    return out.sort((a, b) => b.missing / b.total - a.missing / a.total);
  }

  const api = { parseCsv, readOrders, readEvents, reconcile };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Reconcile = api;
})(typeof window !== "undefined" ? window : globalThis);
