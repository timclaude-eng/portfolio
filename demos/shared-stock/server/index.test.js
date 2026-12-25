// Run with: node --test (Node 22.13 or newer). Uses a real SQLite database in memory, so no account is needed.
import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import worker from "./index.js";

// The small part of Cloudflare's D1 interface that the Worker uses.
function d1() {
  const sqlite = new DatabaseSync(":memory:");
  const exec = ({ sql, params }) => {
    const statement = sqlite.prepare(sql);
    if (/^\s*SELECT/i.test(sql)) return { results: statement.all(...params), meta: { changes: 0 } };
    return { results: [], meta: { changes: Number(statement.run(...params).changes) } };
  };
  const prepare = (sql, params = []) => ({
    sql, params, bind: (...values) => prepare(sql, values),
    run: async () => exec({ sql, params }), first: async () => exec({ sql, params }).results[0] ?? null,
  });
  return {
    prepare,
    async batch(statements) {
      sqlite.exec("BEGIN");
      try { const results = statements.map(exec); sqlite.exec("COMMIT"); return results; } catch (err) { sqlite.exec("ROLLBACK"); throw err; }
    },
  };
}

function server({ allowed = true } = {}) {
  const limiter = { limit: async () => ({ success: allowed }) };
  const env = { DB: d1(), NEW_SHOPS: limiter, REQUESTS: limiter };
  return async (method, path, { token, body, origin = "https://timclaude-eng.github.io" } = {}) => {
    const headers = new Headers({ "X-Test": "1" });
    const all = { Origin: origin, Authorization: token && `Bearer ${token}` };
    const request = { method, url: `https://example.test${path}`, headers: { get: (h) => all[h] ?? headers.get(h) }, json: async () => JSON.parse(body === undefined ? "" : JSON.stringify(body)) };
    const response = await worker.fetch(request, env);
    return { status: response.status, ...(response.status === 204 || response.headers.get("Content-Type")?.startsWith("text") ? {} : await response.json()) };
  };
}
async function open(call = server()) {
  const { shop } = await call("POST", "/shops");
  const manager = (await call("POST", "/sessions", { body: { shop, role: "manager" } })).token;
  const staff = (await call("POST", "/sessions", { body: { shop, role: "staff" } })).token;
  const get = async (name, token = manager) => (await call("GET", "/stock", { token })).products.find((p) => p.name === name);
  const change = (token, productId, type, amount) => call("POST", "/changes", { token, body: { productId, type, amount } });
  return { call, shop, manager, staff, get, change };
}

test("a new shop has the sample stock and history", async () => {
  const { call, manager } = await open();
  const s = await call("GET", "/stock", { token: manager });
  assert.equal(s.products.length, 5);
  assert.equal(s.changes.length, 10);
  assert.deepEqual(s.me, { name: "Maya", role: "manager" });
  assert.equal(s.products.some((p) => p.daysLeft > 0), true);
});
test("a sale by one person shows for the other, with their name", async () => {
  const { call, manager, staff, get, change } = await open();
  const before = await get("Canvas tote");
  assert.equal((await change(staff, before.id, "sold", 2)).status, 200);
  const s = await call("GET", "/stock", { token: manager });
  assert.equal(s.products.find((p) => p.id === before.id).quantity, before.quantity - 2);
  const { person, type, change: amount, after } = s.changes[0];
  assert.deepEqual({ person, type, amount, after }, { person: "Sam", type: "sold", amount: -2, after: before.quantity - 2 });
});
test("two people can't both sell the last one", async () => {
  const { call, manager, staff, get, change } = await open();
  const { id } = await get("Canvas tote");
  await change(manager, id, "counted", 1);
  const results = await Promise.all([change(manager, id, "sold", 1), change(staff, id, "sold", 1)]);
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
  assert.equal((await get("Canvas tote")).quantity, 0);
  assert.equal((await call("GET", "/stock", { token: manager })).changes.filter((c) => c.name === "Canvas tote" && c.type === "sold" && c.after === 0).length, 1);
});
test("ten sales at once are all counted", async () => {
  const { manager, staff, get, change } = await open();
  const { id } = await get("Canvas tote");
  await change(manager, id, "counted", 25);
  await Promise.all(Array.from({ length: 10 }, (_, i) => change(i % 2 ? manager : staff, id, "sold", 1)));
  assert.equal((await get("Canvas tote")).quantity, 15);
});
test("selling too many changes nothing and says how many are left", async () => {
  const { manager, staff, get, change } = await open();
  const { id } = await get("Canvas tote");
  await change(manager, id, "counted", 3);
  const r = await change(staff, id, "sold", 4);
  assert.deepEqual([r.status, r.error], [409, "Not saved. Only 3 left of Canvas tote."]);
  assert.equal((await get("Canvas tote")).quantity, 3);
});
test("staff can't count, add, edit, remove or restore", async () => {
  const { call, staff, get, change } = await open();
  const { id, quantity } = await get("Canvas tote");
  const body = { name: "Hat", quantity: 1, reorderAt: 1 };
  const tries = [
    await change(staff, id, "counted", 99),
    await call("POST", "/products", { token: staff, body }),
    await call("PATCH", `/products/${id}`, { token: staff, body }),
    await call("DELETE", `/products/${id}`, { token: staff }),
    await call("POST", `/products/${id}/restore`, { token: staff }),
  ];
  assert.deepEqual(tries.map((r) => r.status), [403, 403, 403, 403, 403]);
  assert.equal((await get("Canvas tote")).quantity, quantity);
});
test("a manager can add and edit, and names can't repeat", async () => {
  const { call, manager, get } = await open();
  const add = (name) => call("POST", "/products", { token: manager, body: { name, quantity: 4, reorderAt: 2 } });
  assert.equal((await add("Hat")).status, 200);
  const again = await add("HAT");
  assert.deepEqual([again.status, again.error], [409, '"HAT" is already in your list.']);
  const { id } = await get("Hat");
  const edited = await call("PATCH", `/products/${id}`, { token: manager, body: { name: "Sun hat", reorderAt: 5 } });
  assert.equal(edited.changes[0].note, "renamed from Hat, reorder at 5, was 2");
  assert.equal((await get("Sun hat")).status, "low");
  assert.equal((await call("PATCH", `/products/${id}`, { token: manager, body: { name: "Linen shirt", reorderAt: 5 } })).status, 409);
  assert.equal((await call("GET", "/stock", { token: manager })).changes[0].id, edited.changes[0].id);
  const capitals = await call("PATCH", `/products/${id}`, { token: manager, body: { name: "Sun Hat", reorderAt: 5 } });
  assert.equal(capitals.changes[0].note, "renamed from Sun hat");
});
test("a removed product can be put back, but not sold", async () => {
  const { call, manager, staff, get, change } = await open();
  const { id, quantity } = await get("Wool beanie");
  await call("DELETE", `/products/${id}`, { token: manager });
  assert.equal(await get("Wool beanie"), undefined);
  assert.equal((await change(staff, id, "sold", 1)).status, 404);
  await call("POST", `/products/${id}/restore`, { token: manager });
  assert.equal((await get("Wool beanie")).quantity, quantity);
});
test("one shop can't see or change another", async () => {
  const call = server();
  const a = await open(call), b = await open(call);
  const { id, quantity } = await a.get("Canvas tote");
  assert.equal((await b.change(b.manager, id, "sold", 1)).status, 404);
  assert.equal((await call("PATCH", `/products/${id}`, { token: b.manager, body: { name: "Mine", reorderAt: 1 } })).status, 404);
  assert.equal((await call("DELETE", `/products/${id}`, { token: b.manager })).status, 404);
  assert.equal((await a.get("Canvas tote")).quantity, quantity);
});
test("bad sign-ins, amounts, addresses and origins are refused", async () => {
  const { call, shop, staff, get, change } = await open();
  const { id } = await get("Canvas tote");
  assert.equal((await call("GET", "/stock")).status, 401);
  assert.equal((await call("GET", "/stock", { token: "wrong" })).status, 401);
  assert.equal((await call("POST", "/sessions", { body: { shop, role: "owner" } })).status, 404);
  for (const amount of [0, -1, 1.5, "", null, "x", 1e9]) assert.equal((await change(staff, id, "sold", amount)).status, 400);
  assert.equal((await call("POST", "/changes", { token: staff })).status, 400);
  assert.equal((await call("GET", "/stock", { token: staff, origin: "https://example.com" })).status, 403);
});
test("shops expire after a day and are deleted when a new one starts", async () => {
  const call = server();
  const old = await open(call);
  const realNow = Date.now;
  try {
    Date.now = () => realNow() + 25 * 60 * 60 * 1000;
    assert.equal((await call("GET", "/stock", { token: old.manager })).status, 401);
    assert.equal((await call("POST", "/sessions", { body: { shop: old.shop, role: "staff" } })).status, 404);
    await open(call);
  } finally { Date.now = realNow; }
  assert.equal((await call("GET", "/stock", { token: old.manager })).status, 401); // gone, not just hidden
});
test("too many requests are refused", async () => {
  assert.equal((await server({ allowed: false })("POST", "/shops")).status, 429);
});
