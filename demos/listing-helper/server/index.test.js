// Run with: node --test. A stand-in AI gives scripted answers, so no account or allowance is used.
import test from "node:test";
import assert from "node:assert/strict";
import worker, { createListing } from "./index.js";

const shirt = { type: "top", item: "Linen shirt", chest: "52", length: "70", fabric: "Linen", colours: "White" };
const good = { title: "White linen shirt", description: "A white linen shirt. The chest is 52 cm." };
const fakeAi = (...answers) => ({ calls: 0, async run() { const a = answers[this.calls++]; if (a instanceof Error) throw a; return { response: a }; } });
const send = (body, { ai = fakeAi(good, { unsupported: [] }), allowed = true, origin = "https://timclaude-eng.github.io", method = "POST" } = {}) =>
  worker.fetch(
    { url: "https://server.test/", method, headers: new Headers({ Origin: origin }), json: async () => JSON.parse(body) },
    { AI: ai, LIMITER: { limit: async () => ({ success: allowed }) } });

test("a clean draft takes two AI calls", async () => {
  const ai = fakeAi(good, { unsupported: [] });
  const r = await createListing(ai, shirt);
  assert.equal(ai.calls, 2);
  assert.equal(r.rewritten, false);
  assert.deepEqual(r.warnings, []);
  assert.equal(r.details.includes("Fabric: Linen"), true);
});
test("a made-up claim causes one rewrite", async () => {
  const ai = fakeAi({ ...good, description: "Breathable summer shirt." }, { unsupported: ["summer"] }, good, { unsupported: [] });
  const r = await createListing(ai, shirt);
  assert.equal(ai.calls, 4);
  assert.equal(r.rewritten, true);
  assert.equal(r.description, good.description);
  assert.deepEqual(r.warnings, []);
});
test("a made-up number is caught even if the AI check misses it", async () => {
  const bad = { ...good, description: "The chest is 60 cm." };
  const r = await createListing(fakeAi(bad, { unsupported: [] }, bad, { unsupported: [] }), shirt);
  assert.deepEqual(r.warnings, ["The number 60 is not in the facts"]);
});
test("a long title is caught", async () => {
  const r = await createListing(fakeAi({ ...good, title: "x".repeat(61) }, { unsupported: [] }, good, { unsupported: [] }), shirt);
  assert.equal(r.rewritten, true);
});
test("answers that arrive as text also work", async () => {
  const r = await createListing(fakeAi(JSON.stringify(good), '{"unsupported":[]}'), shirt);
  assert.equal(r.title, good.title);
});
test("a good request succeeds and allows the portfolio site", async () => {
  const res = await send(JSON.stringify(shirt));
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("Access-Control-Allow-Origin"), "https://timclaude-eng.github.io");
});
test("bad requests are refused without using the AI", async () => {
  const ai = fakeAi();
  assert.equal((await send("{}", { ai })).status, 400);
  assert.equal((await send("not json", { ai })).status, 400);
  assert.equal((await send("null", { ai })).status, 400);
  assert.equal((await send("{}", { ai, origin: "https://example.com" })).status, 403);
  assert.equal((await send(JSON.stringify(shirt), { ai, allowed: false })).status, 429);
  assert.equal(ai.calls, 0);
});
test("one bad answer or error is retried", async () => {
  const ai = fakeAi({ title: "" }, good, new Error("busy"), { unsupported: [] });
  const r = await createListing(ai, shirt);
  assert.equal(ai.calls, 4);
  assert.equal(r.title, good.title);
  assert.equal(r.rewritten, false);
});
test("a title with only some colours or sizes is rewritten", async () => {
  const two = { ...shirt, colours: "White, navy", sizes: "M, L" };
  const all = { ...good, title: "Linen shirt, white or navy, M or L" };
  const r = await createListing(fakeAi({ ...good, title: "White linen shirt M" }, { unsupported: [] }, all, { unsupported: [] }), two);
  assert.equal(r.rewritten, true);
  assert.deepEqual(r.warnings, []);
  const none = await createListing(fakeAi({ ...good, title: "Linen shirt" }, { unsupported: [] }), two);
  assert.equal(none.rewritten, false);
});
test("a claim the seller didn't make is caught even if the AI check misses it", async () => {
  const claim = { ...good, description: "The shirt is used and in good condition." };
  const fixed = await createListing(fakeAi(claim, { unsupported: [] }, good, { unsupported: [] }), shirt);
  assert.equal(fixed.rewritten, true);
  assert.deepEqual(fixed.warnings, []);
  const stuck = await createListing(fakeAi(claim, { unsupported: [] }, claim, { unsupported: [] }), shirt);
  assert.deepEqual(stuck.warnings, ['The seller didn\'t say "good condition"']);
});
test("the seller's own claims are allowed, and part-words don't count", async () => {
  const mine = { ...good, description: "A like-new shirt in soft linen." };
  const r = await createListing(fakeAi(mine, { unsupported: [] }), { ...shirt, notes: "Like new, very soft" });
  assert.equal(r.rewritten, false);
  const word = await createListing(fakeAi({ ...good, description: "A shirt with a software logo." }, { unsupported: [] }), shirt);
  assert.equal(word.rewritten, false);
});
test("AI failures give a clear message", async () => {
  assert.equal((await send(JSON.stringify(shirt), { ai: fakeAi(new Error("limit"), new Error("limit")) })).status, 503);
  assert.equal((await send(JSON.stringify(shirt), { ai: fakeAi({ title: "" }, { title: "" }) })).status, 503);
});
