// Run with: node --test. A stand-in AI gives scripted answers, so no account or allowance is used.
import test from "node:test";
import assert from "node:assert/strict";
import worker from "./index.js";
import { readEnquiry } from "./enquiry.js";

const message = "The mug I ordered was chipped. Can I get a refund? Leo";
const good = { name: "Leo", wants: "A refund for a chipped mug", budget: "", topic: "Refund or complaint", urgency: "Normal", reason: "", nextStep: "Pass to a manager", reply: "Hi Leo,\n\nI'm sorry about the mug. A colleague will look into this." };
const fakeAi = (...answers) => ({ calls: 0, async run() { const a = answers[this.calls++]; if (a instanceof Error) throw a; return { response: a }; } });
const send = (body, { ai = fakeAi(good), allowed = true } = {}) =>
  worker.fetch(
    { url: "https://server.test/enquiry", method: "POST", headers: new Headers({ Origin: "https://timclaude-eng.github.io" }), json: async () => JSON.parse(body) },
    { AI: ai, LIMITER: { limit: async () => ({ success: allowed }) } });

test("a careful reply takes one AI call", async () => {
  const ai = fakeAi(good);
  const r = await readEnquiry(ai, message);
  assert.equal(ai.calls, 1);
  assert.equal(r.name, "Leo");
  assert.equal(r.reply, good.reply);
  assert.equal(r.rewritten, false);
  assert.deepEqual(r.warnings, []);
});
test("a promise is rewritten once", async () => {
  const ai = fakeAi({ ...good, reply: "Your refund has been approved." }, { reply: good.reply });
  const r = await readEnquiry(ai, message);
  assert.equal(ai.calls, 2);
  assert.equal(r.reply, good.reply);
  assert.equal(r.rewritten, true);
  assert.deepEqual(r.warnings, []);
});
test("a promise that stays is shown as a warning", async () => {
  const bad = "We will refund you.";
  const r = await readEnquiry(fakeAi({ ...good, reply: bad }, { reply: bad }), message);
  assert.equal(r.warnings.length, 1);
});
test("if the rewrite fails, the first draft is kept with its warning", async () => {
  const r = await readEnquiry(fakeAi({ ...good, reply: "We will refund you." }, new Error("busy"), new Error("busy")), message);
  assert.equal(r.rewritten, false);
  assert.equal(r.warnings.length, 1);
});
test("an invented name doesn't reach the page", async () => {
  const res = await send(JSON.stringify({ message }), { ai: fakeAi({ ...good, name: "Marcus" }) });
  assert.equal(res.status, 200);
  assert.equal((await res.json()).name, "");
});
test("bad requests are refused without using the AI", async () => {
  const ai = fakeAi();
  assert.equal((await send("{}", { ai })).status, 400);
  assert.equal((await send('{"message":5}', { ai })).status, 400);
  assert.equal((await send(JSON.stringify({ message: "x".repeat(2001) }), { ai })).status, 400);
  assert.equal((await send(JSON.stringify({ message }), { ai, allowed: false })).status, 429);
  assert.equal(ai.calls, 0);
});
test("an AI failure is passed to a person", async () => {
  assert.equal((await send(JSON.stringify({ message }), { ai: fakeAi(new Error("limit"), new Error("limit")) })).status, 503);
});
