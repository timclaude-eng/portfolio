// The rules of the app. No page code here, so it can be tested alone.
// Every change is kept in the history, and every function returns a new state instead of editing the old one.
(function (root) {
  "use strict";

  const DAY = 24 * 60 * 60 * 1000;
  const SALES_DAYS = 14; // how far back to look when working out how fast something sells
  const MIN_DAYS = 7; // don't guess from less than a week of records

  const empty = () => ({ products: [], history: [], nextId: 1 });

  function whole(value, label, min) {
    const n = Number(value);
    if (String(value).trim() === "" || !Number.isInteger(n) || n < min) {
      throw new Error(`${label} must be a whole number, ${min} or more.`);
    }
    return n;
  }

  function find(state, id) {
    const product = state.products.find((p) => p.id === id);
    if (!product) throw new Error("Choose a product first.");
    return product;
  }

  function checkName(state, name, ownId) {
    const clean = String(name || "").trim();
    if (!clean) throw new Error("Enter a product name.");
    if (state.products.some((p) => p.id !== ownId && p.name.toLowerCase() === clean.toLowerCase())) throw new Error(`"${clean}" is already in your list.`);
    return clean;
  }

  function addProduct(state, { name, quantity, reorderAt }, now = Date.now()) {
    const clean = checkName(state, name);
    const product = {
      id: state.nextId, name: clean, addedAt: now,
      quantity: whole(quantity, "Stock now", 0), reorderAt: whole(reorderAt, "Reorder at", 0),
    };
    return {
      products: [...state.products, product],
      history: [...state.history, { type: "added", productId: product.id, name: clean, change: product.quantity, after: product.quantity, at: now }],
      nextId: state.nextId + 1,
    };
  }

  // Changes the name and reorder level. The quantity only changes through record(), so the history always explains it.
  function editProduct(state, productId, { name, reorderAt }, now = Date.now()) {
    const product = find(state, productId);
    const next = { name: checkName(state, name, productId), reorderAt: whole(reorderAt, "Reorder at", 0) };
    if (next.name === product.name && next.reorderAt === product.reorderAt) return state;
    const before = { name: product.name, reorderAt: product.reorderAt };
    return {
      ...state,
      products: state.products.map((p) => (p.id === productId ? { ...p, ...next } : p)),
      history: [...state.history, { type: "edited", productId, name: next.name, reorderAt: next.reorderAt, change: 0, after: product.quantity, at: now, before }],
    };
  }

  // type: "sold" and "received" change the stock by an amount. "counted" sets it to what is on the shelf.
  function record(state, { productId, type, amount }, now = Date.now()) {
    const product = find(state, productId);
    let change;
    if (type === "sold") {
      change = -whole(amount, "Amount", 1);
      if (product.quantity + change < 0) {
        throw new Error(`You only have ${product.quantity} of ${product.name}. If that's wrong, record a count first.`);
      }
    } else if (type === "received") change = whole(amount, "Amount", 1);
    else if (type === "counted") change = whole(amount, "Count", 0) - product.quantity;
    else throw new Error("Choose what happened.");
    const after = product.quantity + change;
    return {
      ...state,
      products: state.products.map((p) => (p.id === productId ? { ...p, quantity: after } : p)),
      history: [...state.history, { type, productId, name: product.name, change, after, at: now }],
    };
  }

  function removeProduct(state, productId, now = Date.now()) {
    const product = find(state, productId);
    return {
      ...state,
      products: state.products.filter((p) => p.id !== productId),
      history: [...state.history, { type: "removed", productId, name: product.name, change: 0, after: 0, at: now, product }],
    };
  }

  // Changes are undone newest first, so the stock always goes back to a number it really had.
  function undo(state) {
    const last = state.history[state.history.length - 1];
    if (!last) return state;
    let products;
    if (last.type === "added") products = state.products.filter((p) => p.id !== last.productId);
    else if (last.type === "removed") products = [...state.products, last.product];
    else if (last.type === "edited") products = state.products.map((p) => (p.id === last.productId ? { ...p, ...last.before } : p));
    else products = state.products.map((p) => (p.id === last.productId ? { ...p, quantity: p.quantity - last.change } : p));
    return { ...state, products, history: state.history.slice(0, -1) };
  }

  // Days until it runs out at the recent selling speed, or null when there isn't enough to go on.
  function daysLeft(state, product, now = Date.now()) {
    const days = Math.min(SALES_DAYS, (now - product.addedAt) / DAY);
    if (days < MIN_DAYS || product.quantity === 0) return null;
    const sold = state.history
      .filter((h) => h.productId === product.id && h.type === "sold" && now - h.at <= days * DAY)
      .reduce((sum, h) => sum - h.change, 0);
    return sold ? Math.floor(product.quantity / (sold / days)) : null;
  }

  function summary(state, now = Date.now()) {
    return state.products
      .map((p) => ({ ...p, daysLeft: daysLeft(state, p, now), status: p.quantity === 0 ? "out" : p.quantity <= p.reorderAt ? "low" : "ok" }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  function toCsv(state, now = Date.now()) {
    // The apostrophe stops a spreadsheet from running a product name as a formula.
    const cell = (v) => `"${String(v).replace(/^[=+\-@\t\r]/, "'$&").replace(/"/g, '""')}"`;
    const names = { out: "Out of stock", low: "Reorder", ok: "OK" };
    const rows = summary(state, now).map((p) => [p.name, p.quantity, p.reorderAt, names[p.status], p.daysLeft === null ? "" : p.daysLeft]);
    return [["Product", "In stock", "Reorder at", "Status", "Days left"], ...rows].map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";
  }

  // Two weeks of invented sales for a small clothing shop.
  function sample(now = Date.now()) {
    const start = now - SALES_DAYS * DAY;
    const items = [["Canvas tote", 30, 8, 1, 2], ["Cotton socks, 3 pack", 40, 12, 2, 1], ["Denim jacket", 9, 3, 1, 4], ["Linen shirt", 26, 6, 2, 1], ["Wool beanie", 14, 5, 1, 1]];
    let state = empty();
    for (const [name, quantity, reorderAt] of items) state = addProduct(state, { name, quantity, reorderAt }, start);
    for (let day = 1; day < SALES_DAYS; day++) {
      items.forEach(([, , , amount, every], i) => {
        if (day % every === 0) state = record(state, { productId: i + 1, type: "sold", amount: Math.min(amount, state.products[i].quantity) || 1 }, start + day * DAY);
      });
      if (day === 9) state = record(state, { productId: 2, type: "received", amount: 24 }, start + day * DAY + 1000);
    }
    return state;
  }

  const api = { empty, addProduct, editProduct, record, removeProduct, undo, summary, toCsv, sample };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Stock = api;
})(typeof window !== "undefined" ? window : globalThis);
