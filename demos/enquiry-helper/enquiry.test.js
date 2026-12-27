// Run with: node --test
const test = require("node:test");
const assert = require("node:assert/strict");
const Enquiry = require("./enquiry.js");
const Samples = require("./samples.js");

const answer = { name: "Hannah", wants: "A website", budget: "£2,000", topic: "Sales", urgency: "Normal", reason: "", nextStep: "Book a call", reply: "Hi Hannah, thanks for your message." };
const bakery = Samples.SAMPLES[0].message;
const problems = (reply, message = bakery) => Enquiry.replyProblems(message, reply).length;

test("2k, 2,000 and 2000 are the same number", () => {
  assert.deepEqual(Enquiry.numbers("2k, 2,000 or 2000"), [2000, 2000, 2000]);
  assert.deepEqual(Enquiry.numbers("£2.5k for 5, 6 or 7 days"), [2500, 5, 6, 7]);
  assert.deepEqual(Enquiry.numbers("none"), []);
});
test("details that are in the message are kept", () => {
  const r = Enquiry.trust(bakery, answer);
  assert.equal(r.name, "Hannah");
  assert.equal(r.budget, "£2,000");
  assert.equal(Enquiry.trust(bakery, { ...answer, wants: "to order a website" }).wants, "Order a website");
  assert.deepEqual(r.removed, []);
});
test("an invented name or budget is removed", () => {
  const r = Enquiry.trust(bakery, { ...answer, name: "Sarah", budget: "£5,000" });
  assert.equal(r.name, "");
  assert.equal(r.budget, "");
  assert.equal(r.removed.length, 2);
});
test("part of a word isn't a name", () => {
  assert.equal(Enquiry.trust("Please send a sample", { ...answer, name: "Sam", budget: "" }).name, "");
});
test("'not given' and 'none' mean empty, without a note", () => {
  const r = Enquiry.trust(bakery, { ...answer, name: "Not given", budget: "none" });
  assert.equal(r.name + r.budget, "");
  assert.deepEqual(r.removed, []);
});
test("high urgency without a real quote is kept, but marked to check", () => {
  const late = Samples.SAMPLES[1].message;
  const good = Enquiry.trust(late, { ...answer, urgency: "High", reason: '"birthday present for tomorrow morning"' });
  assert.equal(good.urgency, "High");
  assert.equal(good.reason, "birthday present for tomorrow morning");
  assert.equal(good.checkUrgency, false);
  const bad = Enquiry.trust(late, { ...answer, urgency: "High", reason: "the customer sounds angry" });
  assert.deepEqual([bad.urgency, bad.reason, bad.checkUrgency], ["High", "", true]);
  assert.equal(Enquiry.trust(late, answer).checkUrgency, false);
});
test("promises in a reply are caught", () => {
  for (const bad of [
    "We will refund you in full.", "We\u2019ll happily replace it.", "Your refund has been approved.",
    "Your order will arrive soon.", "The lamp is in stock.", "We guarantee it.", "Have a discount on us, it's 10% off.",
    "We can offer that for free.", "Your parcel has been dispatched.",
  ]) assert.equal(problems(bad) > 0, true);
});
test("careful replies are allowed", () => {
  for (const good of [
    "I'm sorry to hear about the zip. A colleague will look into your refund request.",
    "I'll check whether the lamp is in stock and let you know.",
    "Would you like us to look at what we can offer?",
    "Could you send me your order number?",
    "Thanks for telling us your budget of £2,000.",
  ]) assert.deepEqual(Enquiry.replyProblems(bakery, good), []);
});
test("numbers that aren't in the message are caught", () => {
  assert.deepEqual(Enquiry.replyProblems(bakery, "We'll call at 3."), ["The number 3 isn't in the message"]);
});
test("a very long reply is caught", () => {
  assert.equal(problems("word ".repeat(131)), 1);
});
test("the greeting and sign-off get their own lines", () => {
  assert.equal(Enquiry.layOut("Hi Leo, thank you for writing. We'll look into it. [Your name]"), "Hi Leo,\n\nThank you for writing. We'll look into it.\n\n[Your name]");
  assert.equal(Enquiry.layOut("Dear Leo,\n\nThanks.\n\n[Your name]"), "Dear Leo,\n\nThanks.\n\n[Your name]");
  assert.equal(Enquiry.layOut("Hi J. Novak, thanks."), "Hi J. Novak,\n\nThanks.");
  assert.equal(Enquiry.layOut("Sorry about the zip, and thanks."), "Sorry about the zip, and thanks.");
});
test("finds email and phone without AI", () => {
  assert.deepEqual(Enquiry.contact("Email me at jo.b@example.com. Or +44 7700 900123."), { email: "jo.b@example.com", phone: "+44 7700 900123" });
  assert.deepEqual(Enquiry.contact("Order 4471 from 2026-01-05"), { email: "", phone: "" });
});
test("incomplete AI answers are refused", () => {
  assert.equal(Enquiry.isComplete(answer), true);
  for (const bad of [null, "text", { ...answer, topic: "Weather" }, { ...answer, reply: " " }, { ...answer, nextStep: "Send refund" }])
    assert.equal(Enquiry.isComplete(bad), false);
});
test("the samples agree with themselves and marking works", () => {
  for (const s of Samples.SAMPLES) {
    assert.equal(Enquiry.TOPICS.includes(s.expect.topic) && Enquiry.URGENCY.includes(s.expect.urgency), true);
    if (s.expect.name) assert.equal(s.message.includes(s.expect.name), true);
    if (s.expect.budget) assert.equal(Enquiry.numbers(s.message).includes(s.expect.budget), true);
  }
  const r = Enquiry.trust(bakery, answer);
  assert.deepEqual(Samples.mark(Samples.SAMPLES[0], r, Enquiry.numbers), { name: true, topic: true, urgency: true, budget: true });
  assert.equal(Samples.mark(Samples.SAMPLES[2], r, Enquiry.numbers).budget, false);
});
