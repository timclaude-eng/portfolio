// The rules of the customer service log. No page code here, so it can be tested alone.
(function (root) {
  "use strict";

  const HOUR = 3600000;
  const LATE_HOURS = 24; // a customer waiting longer than this is late
  const TOPICS = ["Delivery", "Refund or return", "Product question", "Complaint", "Other"];
  // reply: the customer is waiting for us. waiting: we're waiting for the customer.
  const STATUS = { reply: "Needs a reply", waiting: "Waiting for customer", done: "Done" };

  const empty = () => ({ items: [], nextId: 1 });

  function check({ customer, topic, details, owner }) {
    const name = String(customer || "").trim();
    const text = String(details || "").trim();
    if (!name) throw new Error("Enter the customer's name or order number.");
    if (!text) throw new Error("Enter what they need.");
    return { customer: name, topic: TOPICS.includes(topic) ? topic : "Other", details: text, owner: String(owner || "").trim() };
  }

  function add(state, values, now = Date.now()) {
    const item = { id: state.nextId, ...check(values), status: "reply", since: now, log: [{ at: now, text: "Enquiry added" }] };
    return { items: [...state.items, item], nextId: state.nextId + 1 };
  }

  function change(state, id, fn) {
    if (!state.items.some((i) => i.id === id)) throw new Error("That enquiry no longer exists.");
    return { ...state, items: state.items.map((i) => (i.id === id ? fn(i) : i)) };
  }

  // Corrects an enquiry. The customer's waiting time carries on, because they still haven't had a reply.
  function edit(state, id, values, now = Date.now()) {
    const next = check(values);
    return change(state, id, (i) => {
      const log = [];
      if (["customer", "topic", "details"].some((k) => next[k] !== i[k])) log.push({ at: now, text: "Details changed" });
      if (next.owner !== i.owner) log.push({ at: now, text: next.owner ? `Now handled by ${next.owner}` : "Nobody assigned" });
      return { ...i, ...next, log: [...i.log, ...log] };
    });
  }

  const LOGGED = { reply: "Customer needs a reply", waiting: "We replied", done: "Marked done" };
  function setStatus(state, id, status, now = Date.now()) {
    if (!STATUS[status]) throw new Error("Choose a status.");
    // Repeating the same status must not restart the customer's waiting time.
    return change(state, id, (i) => (i.status === status ? i : { ...i, status, since: now, log: [...i.log, { at: now, text: LOGGED[status] }] }));
  }

  function addNote(state, id, note, now = Date.now()) {
    const text = String(note || "").trim();
    if (!text) throw new Error("Write a note first.");
    return change(state, id, (i) => ({ ...i, log: [...i.log, { at: now, text }] }));
  }

  // People waiting for us come first, longest wait at the top.
  function list(state, now = Date.now()) {
    const order = { reply: 0, waiting: 1, done: 2 };
    return state.items
      .map((i) => ({ ...i, late: i.status === "reply" && now - i.since > LATE_HOURS * HOUR }))
      .sort((a, b) => order[a.status] - order[b.status] || (a.status === "done" ? b.since - a.since : a.since - b.since));
  }

  function ago(ms) {
    const minutes = Math.floor(Math.max(0, ms) / 60000);
    const say = (n, unit) => `${n} ${unit}${n === 1 ? "" : "s"}`;
    if (minutes < 1) return "less than a minute";
    if (minutes < 60) return say(minutes, "minute");
    if (minutes < 48 * 60) return say(Math.floor(minutes / 60), "hour");
    return say(Math.floor(minutes / 1440), "day");
  }

  // Invented customers and problems.
  function sample(now = Date.now()) {
    const at = (hours) => now - hours * HOUR;
    let s = empty();
    s = add(s, { customer: "Order 1042, Priya", topic: "Refund or return", details: "Returned a jacket last week and hasn't had the refund.", owner: "Ben" }, at(74));
    s = add(s, { customer: "Order 1057, Marcus", topic: "Delivery", details: "Tracking says delivered, but nothing arrived.", owner: "Amira" }, at(30));
    s = add(s, { customer: "Elena", topic: "Product question", details: "Is the canvas tote machine washable?", owner: "" }, at(3));
    s = add(s, { customer: "Order 1049, Tom", topic: "Complaint", details: "Received the wrong size.", owner: "Amira" }, at(50));
    s = add(s, { customer: "Order 1031, Yuki", topic: "Delivery", details: "Asked to change the delivery address.", owner: "Ben" }, at(96));
    s = addNote(s, 4, "Offered an exchange. Asked which size they need.", at(28));
    s = setStatus(s, 4, "waiting", at(28));
    s = setStatus(s, 5, "done", at(90));
    return s;
  }

  const api = { TOPICS, STATUS, empty, add, edit, setStatus, addNote, list, ago, sample };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Enquiries = api;
})(typeof window !== "undefined" ? window : globalThis);
