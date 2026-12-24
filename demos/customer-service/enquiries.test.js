// Run with: node --test
const test = require("node:test");
const assert = require("node:assert/strict");
const E = require("./enquiries.js");

const HOUR = 3600000;
const NOW = Date.UTC(2026, 0, 31);
const add = (s, customer, hoursAgo) => E.add(s, { customer, topic: "Delivery", details: "Late parcel" }, NOW - hoursAgo * HOUR);
const fails = (f, part) => { let m = ""; try { f(); } catch (e) { m = e.message; } assert.equal(m.includes(part), true); };

test("new enquiries need a reply, and need a name and details", () => {
  assert.equal(add(E.empty(), "Ana", 1).items[0].status, "reply");
  fails(() => E.add(E.empty(), { customer: " ", details: "x" }), "name or order number");
  fails(() => E.add(E.empty(), { customer: "Ana", details: "" }), "what they need");
});
test("late means more than 24 hours without our reply", () => {
  const late = (hours) => E.list(add(E.empty(), "Ana", hours), NOW)[0].late;
  assert.deepEqual([24, 25].map(late), [false, true]);
  const replied = E.setStatus(add(E.empty(), "Ana", 50), 1, "waiting", NOW - 40 * HOUR);
  assert.equal(E.list(replied, NOW)[0].late, false);
});
test("the clock restarts when the customer writes back, but not on a repeat click", () => {
  let s = E.setStatus(add(E.empty(), "Ana", 50), 1, "waiting", NOW - 40 * HOUR);
  s = E.setStatus(s, 1, "reply", NOW - 2 * HOUR);
  assert.equal(E.list(s, NOW)[0].late, false);
  s = E.setStatus(s, 1, "reply", NOW);
  assert.equal(s.items[0].since, NOW - 2 * HOUR);
  assert.equal(s.items[0].log.length, 3);
});
test("longest wait comes first, then waiting, then done", () => {
  let s = E.empty();
  for (const [name, hours] of [["new", 1], ["old", 30], ["asked", 60], ["closed", 90]]) s = add(s, name, hours);
  s = E.setStatus(E.setStatus(s, 3, "waiting", NOW), 4, "done", NOW);
  assert.deepEqual(E.list(s, NOW).map((i) => i.customer), ["old", "new", "asked", "closed"]);
});
test("notes are kept and don't reset the wait", () => {
  const s = E.addNote(add(E.empty(), "Ana", 30), 1, " Called courier ", NOW);
  assert.equal(s.items[0].log[1].text, "Called courier");
  assert.equal(E.list(s, NOW)[0].late, true);
  fails(() => E.addNote(s, 1, " "), "Write a note");
  fails(() => E.addNote(s, 9, "x"), "no longer exists");
});
test("an enquiry can be corrected without restarting the wait", () => {
  const values = { customer: "Ana", topic: "Delivery", details: "Late parcel", owner: "" };
  const s = add(E.empty(), "Ana", 30);
  const after = E.edit(s, 1, { ...values, topic: "Complaint", owner: " Ben " }, NOW).items[0];
  assert.deepEqual([after.topic, after.owner, after.since, after.status], ["Complaint", "Ben", s.items[0].since, "reply"]);
  assert.deepEqual(after.log.map((l) => l.text), ["Enquiry added", "Details changed", "Now handled by Ben"]);
  assert.equal(E.edit(s, 1, values, NOW).items[0].log.length, 1);
  fails(() => E.edit(s, 1, { ...values, details: " " }), "what they need");
  fails(() => E.edit(s, 9, values), "no longer exists");
});
test("waiting times read naturally", () => {
  assert.deepEqual([0, 60000, 59 * 60000, HOUR, 47 * HOUR, 48 * HOUR].map(E.ago), ["less than a minute", "1 minute", "59 minutes", "1 hour", "47 hours", "2 days"]);
});
test("the sample has two late customers", () => {
  assert.equal(E.list(E.sample(NOW), NOW).filter((i) => i.late).length, 2);
});
