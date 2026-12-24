// The rules of the rota. No page code here, so it can be tested alone.
// Dates are "2026-01-31" and times are "09:00". Shifts can't run past midnight.
(function (root) {
  "use strict";

  const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
  const minutes = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
  const time = (m) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
  const isTime = (t) => /^([01]\d|2[0-3]):[0-5]\d$/.test(t || "");

  // Uses UTC so that clock changes never skip or repeat a day.
  const addDays = (date, n) => new Date(Date.parse(`${date}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
  const weekday = (date) => (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7; // Monday is 0
  const mondayOf = (date) => addDays(date, -weekday(date));

  const empty = () => ({ staff: [], shifts: [], hours: DAYS.map(() => ({ open: "09:00", close: "18:00", closed: false })), nextId: 1 });

  function checkStaff(state, { name, maxHours }, ownId) {
    const clean = String(name || "").trim();
    if (!clean) throw new Error("Enter a name.");
    if (state.staff.some((p) => p.id !== ownId && p.name.toLowerCase() === clean.toLowerCase())) throw new Error(`${clean} is already on the list.`);
    const max = Number(maxHours);
    if (!(max > 0 && max <= 100)) throw new Error("Most hours a week must be between 1 and 100.");
    return { name: clean, maxHours: max };
  }

  const addStaff = (state, values) => ({ ...state, staff: [...state.staff, { id: state.nextId, ...checkStaff(state, values) }], nextId: state.nextId + 1 });

  // Their shifts stay, because shifts point to the person's id and not their name.
  function updateStaff(state, id, values) {
    if (!state.staff.some((p) => p.id === id)) throw new Error("That person is no longer on the list.");
    const next = checkStaff(state, values, id);
    return { ...state, staff: state.staff.map((p) => (p.id === id ? { ...p, ...next } : p)) };
  }

  const removeStaff = (state, id) => ({ ...state, staff: state.staff.filter((p) => p.id !== id), shifts: state.shifts.filter((s) => s.staffId !== id) });

  function addShift(state, { staffId, date, start, end }) {
    const person = state.staff.find((p) => p.id === staffId);
    if (!person) throw new Error("Choose a person first.");
    if (!isTime(start) || !isTime(end)) throw new Error("Enter a start and finish time.");
    if (minutes(end) <= minutes(start)) throw new Error("The finish must be later than the start, on the same day.");
    const clash = state.shifts.find((s) => s.staffId === staffId && s.date === date && minutes(s.start) < minutes(end) && minutes(start) < minutes(s.end));
    if (clash) throw new Error(`Not saved. ${person.name} already works ${clash.start} to ${clash.end} on ${DAYS[weekday(date)]}.`);
    return { ...state, shifts: [...state.shifts, { id: state.nextId, staffId, date, start, end }], nextId: state.nextId + 1 };
  }

  const removeShift = (state, id) => ({ ...state, shifts: state.shifts.filter((s) => s.id !== id) });

  // Checked like a new shift, but without clashing with its own old times.
  function updateShift(state, id, values) {
    if (!state.shifts.some((s) => s.id === id)) throw new Error("That shift no longer exists.");
    const next = addShift(removeShift(state, id), values);
    return { ...next, nextId: state.nextId, shifts: next.shifts.map((s) => (s.id === state.nextId ? { ...s, id } : s)) };
  }

  function setHours(state, day, { open, close, closed }) {
    if (!closed && (!isTime(open) || !isTime(close) || minutes(close) <= minutes(open))) throw new Error(`${DAYS[day]} must close later than it opens.`);
    return { ...state, hours: state.hours.map((h, i) => (i === day ? { open, close, closed: Boolean(closed) } : h)) };
  }

  // Opening times when nobody is working.
  function gaps(hours, shifts) {
    if (hours.closed) return [];
    const out = [];
    let covered = minutes(hours.open);
    const close = minutes(hours.close);
    for (const s of [...shifts].sort((a, b) => minutes(a.start) - minutes(b.start))) {
      if (covered >= close) break;
      if (minutes(s.start) > covered) out.push([time(covered), time(Math.min(minutes(s.start), close))]);
      covered = Math.max(covered, minutes(s.end));
    }
    if (covered < close) out.push([time(covered), time(close)]);
    return out;
  }

  function week(state, monday) {
    const days = DAYS.map((name, i) => {
      const date = addDays(monday, i);
      const shifts = state.shifts.filter((s) => s.date === date).sort((a, b) => minutes(a.start) - minutes(b.start));
      return { name, date, shifts, closed: state.hours[i].closed, gaps: gaps(state.hours[i], shifts) };
    });
    const totals = state.staff.map((p) => {
      const worked = days.flatMap((d) => d.shifts).filter((s) => s.staffId === p.id).reduce((sum, s) => sum + minutes(s.end) - minutes(s.start), 0);
      return { ...p, hours: Math.round(worked / 6) / 10, over: worked > p.maxHours * 60 };
    }).sort((a, b) => a.name.localeCompare(b.name));
    return { days, totals, shiftCount: days.reduce((n, d) => n + d.shifts.length, 0) };
  }

  function copyWeek(state, from, to) {
    if (week(state, to).shiftCount) throw new Error("This week already has shifts.");
    const shifts = week(state, from).days.flatMap((d) => d.shifts);
    if (!shifts.length) throw new Error("There are no shifts last week to copy.");
    return shifts.reduce((s, x) => addShift(s, { ...x, date: addDays(to, weekday(x.date)) }), state);
  }

  // An invented shop with two problems to find: a gap on Wednesday and someone over their hours.
  function sample(today) {
    const monday = mondayOf(today);
    let s = empty();
    s = setHours(s, 6, { open: "10:00", close: "16:00", closed: true });
    for (const [name, maxHours] of [["Amira", 40], ["Ben", 24], ["Chloe", 20]]) s = addStaff(s, { name, maxHours });
    const plan = [[1, 0, "09:00", "17:00"], [2, 0, "12:00", "18:00"], [1, 1, "09:00", "18:00"], [1, 2, "09:00", "14:00"], [2, 2, "16:00", "18:00"],
      [1, 3, "09:00", "17:00"], [3, 3, "12:00", "18:00"], [2, 4, "09:00", "18:00"], [3, 4, "12:00", "18:00"], [2, 5, "09:00", "18:00"], [3, 5, "10:00", "16:00"]];
    for (const [staffId, day, start, end] of plan) s = addShift(s, { staffId, date: addDays(monday, day), start, end });
    return s;
  }

  const api = { DAYS, addDays, mondayOf, empty, addStaff, updateStaff, removeStaff, addShift, updateShift, removeShift, setHours, week, copyWeek, sample };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Rota = api;
})(typeof window !== "undefined" ? window : globalThis);
