// Run with: node --test
const test = require("node:test");
const assert = require("node:assert/strict");
const R = require("./rota.js");

const MON = "2026-01-26";
const team = () => R.addStaff(R.addStaff(R.empty(), { name: "Ana", maxHours: 10 }), { name: "Bo", maxHours: 40 });
const shift = (s, staffId, start, end, date = MON) => R.addShift(s, { staffId, date, start, end });
const fails = (f, part) => { let m = ""; try { f(); } catch (e) { m = e.message; } assert.equal(m.includes(part), true); };

test("weeks start on Monday, across months and leap days", () => {
  assert.equal(R.mondayOf("2026-02-01"), MON);
  assert.equal(R.mondayOf(MON), MON);
  assert.equal(R.addDays("2028-02-28", 1), "2028-02-29");
});
test("a person can't be booked twice at once, but can work a split shift", () => {
  const s = shift(team(), 1, "09:00", "12:00");
  fails(() => shift(s, 1, "11:00", "14:00"), "Ana already works 09:00 to 12:00 on Monday");
  assert.equal(shift(s, 1, "12:00", "14:00").shifts.length, 2);
  assert.equal(shift(s, 2, "09:00", "12:00").shifts.length, 2);
});
test("a shift can be changed, with the same checks as a new one", () => {
  const s = shift(shift(team(), 1, "09:00", "12:00"), 1, "13:00", "15:00");
  const [first, second] = s.shifts;
  const change = (id, values) => R.updateShift(s, id, { staffId: 1, date: MON, start: "09:00", end: "12:30", ...values });
  assert.equal(change(first.id, {}).shifts.find((x) => x.id === first.id).end, "12:30");
  const moved = change(first.id, { staffId: 2, date: "2026-01-27" });
  assert.deepEqual(moved.shifts.map((x) => [x.id, x.staffId, x.date]).sort(), [[first.id, 2, "2026-01-27"], [second.id, 1, MON]]);
  fails(() => change(first.id, { end: "14:00" }), "Ana already works 13:00 to 15:00");
  fails(() => change(99, {}), "no longer exists");
  assert.equal(s.shifts[0].end, "12:00");
});
test("bad times and missing people are refused", () => {
  fails(() => shift(team(), 1, "17:00", "09:00"), "later than the start");
  fails(() => shift(team(), 1, "", "09:00"), "start and finish");
  fails(() => shift(team(), 9, "09:00", "10:00"), "Choose a person");
});
test("finds when nobody is working", () => {
  const gaps = (s) => R.week(s, MON).days[0].gaps;
  assert.deepEqual(gaps(team()), [["09:00", "18:00"]]);
  assert.deepEqual(gaps(shift(shift(team(), 1, "10:00", "13:00"), 2, "14:00", "17:00")), [["09:00", "10:00"], ["13:00", "14:00"], ["17:00", "18:00"]]);
  assert.deepEqual(gaps(shift(shift(team(), 1, "08:00", "14:00"), 2, "10:00", "20:00")), []);
  assert.deepEqual(gaps(shift(team(), 1, "19:00", "20:00")), [["09:00", "18:00"]]);
  assert.deepEqual(gaps(R.setHours(team(), 0, { closed: true })), []);
});
test("adds up hours and warns only above the limit", () => {
  let s = shift(team(), 1, "09:00", "14:00");
  s = shift(s, 1, "09:00", "14:00", "2026-01-27");
  assert.deepEqual([R.week(s, MON).totals[0].hours, R.week(s, MON).totals[0].over], [10, false]);
  s = shift(s, 1, "14:00", "14:30");
  assert.deepEqual([R.week(s, MON).totals[0].hours, R.week(s, MON).totals[0].over], [10.5, true]);
});
test("copies a week only into an empty one", () => {
  const next = R.addDays(MON, 7);
  const s = R.copyWeek(shift(team(), 1, "09:00", "12:00", "2026-01-28"), MON, next);
  assert.equal(R.week(s, next).days[2].shifts.length, 1);
  fails(() => R.copyWeek(s, MON, next), "already has shifts");
  fails(() => R.copyWeek(team(), MON, next), "no shifts last week");
});
test("a person can be renamed and given a new limit, and keeps their shifts", () => {
  const s = shift(team(), 1, "09:00", "14:00");
  const w = R.week(R.updateStaff(s, 1, { name: " Anna ", maxHours: "4" }), MON);
  assert.deepEqual([w.totals[0].name, w.totals[0].hours, w.totals[0].over], ["Anna", 5, true]);
  assert.equal(R.updateStaff(s, 1, { name: "ANA", maxHours: 10 }).staff[0].name, "ANA");
  fails(() => R.updateStaff(s, 1, { name: "bo", maxHours: 10 }), "already on the list");
  fails(() => R.updateStaff(s, 1, { name: "Ana", maxHours: "" }), "between 1 and 100");
  fails(() => R.updateStaff(s, 9, { name: "Cy", maxHours: 10 }), "no longer on the list");
});
test("removing a person removes their shifts", () => {
  assert.equal(R.removeStaff(shift(team(), 1, "09:00", "12:00"), 1).shifts.length, 0);
});
test("staff and opening hours are checked", () => {
  fails(() => R.addStaff(team(), { name: " ana ", maxHours: 10 }), "already on the list");
  fails(() => R.addStaff(team(), { name: "Cy", maxHours: "0" }), "between 1 and 100");
  fails(() => R.setHours(team(), 0, { open: "18:00", close: "09:00" }), "close later");
});
test("the sample has one gap and one person over their hours", () => {
  const w = R.week(R.sample("2026-01-29"), MON);
  assert.deepEqual(w.days.flatMap((d) => d.gaps), [["14:00", "16:00"]]);
  assert.deepEqual(w.totals.filter((t) => t.over).map((t) => t.name), ["Ben"]);
});
