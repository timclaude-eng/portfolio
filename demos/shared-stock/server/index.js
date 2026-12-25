// Cloudflare Worker: shared stock with roles, stored in a D1 (SQLite) database.
// Every change is one transaction that writes the history row and updates the stock under the same condition,
// so both happen or neither does, and two people can't both sell the last item.
import Stock from "../../stock-tracker/stock.js";
import SCHEMA from "./schema.js";

const ORIGINS = ["https://timclaude-eng.github.io", "http://localhost:8765"];
const DAY = 24 * 60 * 60 * 1000;
const SALES_DAYS = 14; // how far back to look when working out how fast something sells
const MIN_DAYS = 7; // don't guess from less than a week of records
const MAX_PRODUCTS = 100;
const MAX_NUMBER = 1000000;
const PEOPLE = { manager: "Maya", staff: "Sam" };

class Problem extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

const randomHex = (bytes) => toHex(crypto.getRandomValues(new Uint8Array(bytes)));
const toHex = (bytes) => [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
const hash = async (text) => toHex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text))));

function whole(value, label, min) {
  const n = Number(value);
  if (String(value ?? "").trim() === "" || !Number.isInteger(n) || n < min || n > MAX_NUMBER) {
    throw new Problem(400, `${label} must be a whole number, ${min} or more.`);
  }
  return n;
}
function productName(value) {
  const name = String(value ?? "").trim().slice(0, 80);
  if (!name) throw new Problem(400, "Enter a product name.");
  return name;
}

// A new shop starts with two weeks of invented sales, the same ones the one-device Stock Tracker uses.
async function createShop(db, now) {
  await db.batch(SCHEMA.map((sql) => db.prepare(sql)));
  const shop = randomHex(16);
  const sample = Stock.sample(now);
  await db.batch([
    db.prepare("DELETE FROM shops WHERE id IN (SELECT id FROM shops WHERE created_at <= ? ORDER BY created_at LIMIT 20)").bind(now - DAY),
    db.prepare("INSERT INTO shops (id, created_at) VALUES (?, ?)").bind(shop, now),
    ...Object.entries(PEOPLE).map(([role, name]) => db.prepare("INSERT INTO people (shop_id, name, role) VALUES (?, ?, ?)").bind(shop, name, role)),
    db.prepare(`INSERT INTO products (shop_id, name, quantity, reorder_at, added_at)
      SELECT ?1, value ->> 'name', value ->> 'quantity', value ->> 'reorderAt', value ->> 'addedAt' FROM json_each(?2)`)
      .bind(shop, JSON.stringify(sample.products)),
    db.prepare(`INSERT INTO changes (shop_id, product_id, person_id, type, name, change, after, at)
      SELECT ?1, p.id, w.id, h.value ->> 'type', p.name, h.value ->> 'change', h.value ->> 'after', h.value ->> 'at'
      FROM json_each(?2) h
      JOIN products p ON p.shop_id = ?1 AND p.name = h.value ->> 'name'
      JOIN people w ON w.shop_id = ?1 AND w.role = CASE h.value ->> 'type' WHEN 'sold' THEN 'staff' ELSE 'manager' END
      ORDER BY h.key`)
      .bind(shop, JSON.stringify(sample.history)),
  ]);
  return { shop };
}

// The demo has no passwords: anyone with a shop's private link can sign in as either person.
async function signIn(db, { shop, role }, now) {
  const person = await db.prepare(`SELECT w.id, w.name, w.role FROM people w JOIN shops s ON s.id = w.shop_id
    WHERE s.id = ? AND s.created_at > ? AND w.role = ?`).bind(String(shop ?? ""), now - DAY, String(role ?? "")).first();
  if (!person) throw new Problem(404, "This demo shop has expired. Start a new one.");
  const token = randomHex(32);
  await db.prepare("INSERT INTO sessions (token_hash, person_id) VALUES (?, ?)").bind(await hash(token), person.id).run();
  return { token, name: person.name, role: person.role };
}

// The role comes from the database, never from the page.
async function whoIs(db, request, now) {
  const token = (request.headers.get("Authorization") || "").replace(/^Bearer /, "");
  const me = token && await db.prepare(`SELECT w.id, w.name, w.role, w.shop_id AS shop FROM sessions t
    JOIN people w ON w.id = t.person_id JOIN shops s ON s.id = w.shop_id
    WHERE t.token_hash = ? AND s.created_at > ?`).bind(await hash(token), now - DAY).first();
  if (!me) throw new Problem(401, "This demo shop has expired. Start a new one.");
  return me;
}

async function stock(db, me, now) {
  const [products, changes] = await db.batch([
    db.prepare(`SELECT id, name, quantity, reorder_at AS reorderAt, added_at AS addedAt,
        (SELECT -COALESCE(SUM(c.change), 0) FROM changes c WHERE c.product_id = p.id AND c.type = 'sold' AND c.at >= ?2) AS sold
      FROM products p WHERE shop_id = ?1 AND removed_at IS NULL ORDER BY name`).bind(me.shop, now - SALES_DAYS * DAY),
    db.prepare(`SELECT c.id, c.type, c.name, c.change, c.after, c.note, c.at, w.name AS person
      FROM changes c JOIN people w ON w.id = c.person_id WHERE c.shop_id = ? ORDER BY c.id DESC LIMIT 10`).bind(me.shop),
  ]);
  return {
    me: { name: me.name, role: me.role },
    products: products.results.map(({ sold, addedAt, ...p }) => {
      const days = Math.min(SALES_DAYS, (now - addedAt) / DAY);
      return {
        ...p,
        status: p.quantity === 0 ? "out" : p.quantity <= p.reorderAt ? "low" : "ok",
        daysLeft: days < MIN_DAYS || !p.quantity || !sold ? null : Math.floor(p.quantity / (sold / days)),
      };
    }),
    changes: changes.results,
  };
}

const findProduct = (db, me, id) =>
  db.prepare("SELECT name, quantity FROM products WHERE id = ? AND shop_id = ? AND removed_at IS NULL").bind(id, me.shop).first();
const GONE = "That product isn't in the list any more.";

async function recordChange(db, me, input, now) {
  const { type } = input;
  const id = whole(input.productId, "Product", 1);
  if (!["sold", "received", "counted"].includes(type)) throw new Problem(400, "Choose what happened.");
  if (type === "counted") managerOnly(me);
  const amount = whole(input.amount, type === "counted" ? "Count" : "Amount", type === "counted" ? 0 : 1);

  // ?3 is the amount. The same condition guards both statements.
  const after = { sold: "quantity - ?3", received: "quantity + ?3", counted: "?3" }[type];
  const allowed = `id = ?1 AND shop_id = ?2 AND removed_at IS NULL AND ${after} BETWEEN 0 AND ${MAX_NUMBER}`;
  const [saved] = await db.batch([
    db.prepare(`INSERT INTO changes (shop_id, product_id, person_id, type, name, change, after, at)
      SELECT shop_id, id, ?4, ?5, name, ${after} - quantity, ${after}, ?6 FROM products WHERE ${allowed}`).bind(id, me.shop, amount, me.id, type, now),
    db.prepare(`UPDATE products SET quantity = ${after} WHERE ${allowed}`).bind(id, me.shop, amount),
  ]);
  if (saved.meta.changes) return;
  const product = await findProduct(db, me, id);
  if (!product) throw new Problem(404, GONE);
  if (type !== "sold") throw new Problem(409, "That's more stock than this demo allows.");
  throw new Problem(409, product.quantity ? `Not saved. Only ${product.quantity} left of ${product.name}.` : `Not saved. ${product.name} is sold out.`);
}

function managerOnly(me) {
  if (me.role !== "manager") throw new Problem(403, "Only a manager can do that.");
}

// Runs a transaction that might give two products the same name.
async function saveName(db, name, statements) {
  try {
    return await db.batch(statements);
  } catch (err) {
    if (/UNIQUE constraint/i.test(err.message)) throw new Problem(409, `"${name}" is already in your list.`);
    throw err;
  }
}

async function addProduct(db, me, input, now) {
  const name = productName(input.name);
  const quantity = whole(input.quantity, "Stock now", 0);
  const reorderAt = whole(input.reorderAt, "Reorder at", 0);
  const { total } = await db.prepare("SELECT COUNT(*) AS total FROM products WHERE shop_id = ?").bind(me.shop).first();
  if (total >= MAX_PRODUCTS) throw new Problem(409, `This demo allows ${MAX_PRODUCTS} products.`);
  await saveName(db, name, [
    db.prepare("INSERT INTO products (shop_id, name, quantity, reorder_at, added_at) VALUES (?, ?, ?, ?, ?)").bind(me.shop, name, quantity, reorderAt, now),
    db.prepare(`INSERT INTO changes (shop_id, product_id, person_id, type, name, change, after, at)
      SELECT shop_id, id, ?3, 'added', name, quantity, quantity, ?4 FROM products WHERE shop_id = ?1 AND name = ?2 AND removed_at IS NULL`).bind(me.shop, name, me.id, now),
  ]);
}

// Changes the name and reorder level. The quantity only changes through recordChange(), so the history always explains it.
async function editProduct(db, me, id, input, now) {
  const name = productName(input.name);
  const reorderAt = whole(input.reorderAt, "Reorder at", 0);
  if (!await findProduct(db, me, id)) throw new Problem(404, GONE);
  // BINARY so that changing only the capitals counts as a change.
  await saveName(db, name, [
    db.prepare(`INSERT INTO changes (shop_id, product_id, person_id, type, name, change, after, note, at)
      SELECT shop_id, id, ?5, 'edited', ?3, 0, quantity,
        CASE WHEN name <> ?3 COLLATE BINARY THEN 'renamed from ' || name ELSE '' END
        || CASE WHEN name <> ?3 COLLATE BINARY AND reorder_at <> ?4 THEN ', ' ELSE '' END
        || CASE WHEN reorder_at <> ?4 THEN 'reorder at ' || CAST(?4 AS INTEGER) || ', was ' || reorder_at ELSE '' END, ?6
      FROM products WHERE id = ?1 AND shop_id = ?2 AND removed_at IS NULL AND (name <> ?3 COLLATE BINARY OR reorder_at <> ?4)`)
      .bind(id, me.shop, name, reorderAt, me.id, now),
    db.prepare("UPDATE products SET name = ?3, reorder_at = ?4 WHERE id = ?1 AND shop_id = ?2 AND removed_at IS NULL").bind(id, me.shop, name, reorderAt),
  ]);
}

// Removed products are only hidden, so they can be put back with their history.
async function setRemoved(db, me, id, removed, now) {
  const where = `id = ?1 AND shop_id = ?2 AND removed_at IS ${removed ? "" : "NOT "}NULL`;
  const [saved] = await saveName(db, "That name", [
    db.prepare(`INSERT INTO changes (shop_id, product_id, person_id, type, name, change, after, at)
      SELECT shop_id, id, ?3, ?4, name, 0, quantity, ?5 FROM products WHERE ${where}`).bind(id, me.shop, me.id, removed ? "removed" : "restored", now),
    db.prepare(`UPDATE products SET removed_at = ?3 WHERE ${where}`).bind(id, me.shop, removed ? now : null),
  ]);
  if (!saved.meta.changes) throw new Problem(404, GONE);
}

async function route(request, env, now) {
  const db = env.DB;
  const key = request.headers.get("CF-Connecting-IP") || "unknown";
  const path = new URL(request.url).pathname;
  const action = `${request.method} ${path.replace(/\/\d+(?=\/|$)/, "/:id")}`;
  const id = Number((path.match(/\/(\d+)/) || [])[1]);

  const limiter = action === "POST /shops" ? env.NEW_SHOPS : env.REQUESTS;
  if (!(await limiter.limit({ key })).success) throw new Problem(429, "That's a lot at once. Wait a minute, then try again.");

  const body = async () => {
    const input = await request.json().catch(() => null);
    if (!input || typeof input !== "object") throw new Problem(400, "The request couldn't be read.");
    return input;
  };

  if (action === "POST /shops") return createShop(db, now);
  if (action === "POST /sessions") return signIn(db, await body(), now);

  const me = await whoIs(db, request, now);
  if (action === "GET /stock") return stock(db, me, now);
  if (action === "POST /changes") await recordChange(db, me, await body(), now);
  else {
    managerOnly(me); // everything below changes the product list
    if (action === "POST /products") await addProduct(db, me, await body(), now);
    else if (action === "PATCH /products/:id") await editProduct(db, me, id, await body(), now);
    else if (action === "DELETE /products/:id") await setRemoved(db, me, id, true, now);
    else if (action === "POST /products/:id/restore") await setRemoved(db, me, id, false, now);
    else throw new Problem(404, "Not found.");
  }
  return stock(db, me, now);
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin");
    if (!ORIGINS.includes(origin)) return new Response("Not allowed", { status: 403 });
    const headers = {
      "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Headers": "Content-Type, Authorization",
      "Access-Control-Allow-Methods": "GET, POST, PATCH, DELETE", "Access-Control-Max-Age": "86400", "Cache-Control": "no-store", Vary: "Origin",
    };
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
    try {
      return Response.json(await route(request, env, Date.now()), { headers });
    } catch (err) {
      if (err instanceof Problem) return Response.json({ error: err.message }, { status: err.status, headers });
      console.error(err);
      return Response.json({ error: "The stock server had a problem. Try again in a moment. If this keeps happening, the free daily limit may be used up." }, { status: 503, headers });
    }
  },
};
