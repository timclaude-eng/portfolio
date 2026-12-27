// The rules of the app: what the AI must return, and which parts of its answer to trust.
// Used by the page, the server and the tests. No page code here, so it can be tested alone.
(function (root) {
  "use strict";

  const MAX_MESSAGE = 2000;
  const MAX_REPLY_WORDS = 130;
  const TOPICS = ["Sales", "Order or delivery", "Refund or complaint", "Other"];
  const URGENCY = ["High", "Normal"];
  const NEXT_STEPS = ["Send the reply", "Ask for more details", "Book a call", "Pass to a manager"];

  const text = (v) => (typeof v === "string" ? v.replace(/[\u2018\u2019]/g, "'").trim() : "");
  // Spaces out words, so "Sam" matches "Sam Lee" but not "sample".
  const plain = (s) => ` ${text(s).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim()} `;
  const includes = (message, words) => plain(words).trim() !== "" && plain(message).includes(plain(words));

  // Reads "2,000", "2000" and "2k" as the same number.
  const numbers = (s) => [...text(s).matchAll(/(\d+(?:,\d{3})+|\d+)(\.\d+)?(k\b)?/gi)]
    .map((m) => Number(m[1].replace(/,/g, "") + (m[2] || "")) * (m[3] ? 1000 : 1));
  const newNumbers = (message, words) => {
    const known = new Set(numbers(message));
    return [...new Set(numbers(words))].filter((n) => !known.has(n));
  };

  // Things only the business can decide. The AI doesn't know its stock, prices or policies.
  // Add to this list when you find another one.
  const PROMISES = [
    [/\bwe(?:'ll| will| can|'ve| have)\s+(?:\w+\s+)?(?:refund|replace|exchange|deliver|compensate|cancel|waive|send you|issue|offer)/i, "makes a promise"],
    [/\b(?:will|has been|have been) (?:\w+ )?(?:refunded|replaced|exchanged|delivered|dispatched|shipped|cancelled|approved|arrive)\b/i, "says something has been or will be done"],
    [/\b(?:is|are|have it|have them|have those)\s+(?:\w+\s+)?(?:in stock|available)\b/i, "says something is available"],
    [/\bguarantee/i, "gives a guarantee"],
    [/\b(?:free of charge|for free|\d+% off|(?:a|your) discount)\b/i, "offers something free or cheaper"],
  ];

  // Email and phone follow fixed patterns, so plain code finds them more reliably than AI.
  function contact(message) {
    const email = text(message).match(/[^\s@<>(),;:]+@[^\s@<>(),;:]+\.[a-z]{2,}/i);
    const phone = (text(message).match(/(?:\+|\b)\d[\d ()-]{7,16}\d\b/g) || [])
      .find((p) => p.replace(/\D/g, "").length >= 9); // shorter ones are more likely dates or order numbers
    return { email: email ? email[0] : "", phone: phone || "" };
  }

  function replyProblems(message, reply) {
    const problems = newNumbers(message, reply).map((n) => `The number ${n} isn't in the message`);
    for (const sentence of text(reply).split(/(?<=[.!?])\s+|\n+/)) {
      // "I'll check whether it is in stock" and questions don't promise anything.
      if (/\?$/.test(sentence) || /\b(?:if|whether)\b/i.test(sentence)) continue;
      for (const [pattern, what] of PROMISES) {
        if (pattern.test(sentence)) { problems.push(`It ${what}: "${sentence}"`); break; }
      }
    }
    if (text(reply).split(/\s+/).length > MAX_REPLY_WORDS) problems.push(`It's longer than ${MAX_REPLY_WORDS} words`);
    return problems;
  }

  const capital = (s) => s.charAt(0).toUpperCase() + s.slice(1);

  // Puts the greeting and the sign-off on their own lines, because the AI often runs them together.
  const layOut = (reply) => text(reply)
    .replace(/^((?:Hi|Hello|Dear)\b[^,!?\n]{0,40},)\s*(\S)/i, (_, greeting, first) => `${greeting}\n\n${first.toUpperCase()}`)
    .replace(/\s*\[Your name\]$/i, "\n\n[Your name]");

  const isComplete = (a) => Boolean(a) && typeof a === "object" && text(a.wants) !== "" && text(a.reply) !== ""
    && TOPICS.includes(a.topic) && URGENCY.includes(a.urgency) && NEXT_STEPS.includes(a.nextStep);

  // Keeps only the details that can be found in the message. Says what was removed.
  function trust(message, answer) {
    const removed = [];
    const none = (v) => /^(?:|none|n\/a|unknown|not (?:given|stated|mentioned|specified|provided))\.?$/i.test(text(v));

    let name = none(answer.name) ? "" : text(answer.name);
    if (name && !includes(message, name)) { removed.push(`the name "${name}"`); name = ""; }

    let budget = none(answer.budget) ? "" : text(answer.budget);
    if (budget && (!numbers(budget).length || newNumbers(message, budget).length)) { removed.push(`the budget "${budget}"`); budget = ""; }

    // The AI should quote the words that make a message urgent. If it can't, the message stays urgent,
    // because missing an urgent customer is worse than checking one who can wait.
    const urgency = answer.urgency;
    let reason = none(answer.reason) ? "" : text(answer.reason).replace(/^["']+|["']+$/g, "");
    if (urgency === "Normal" || !includes(message, reason)) reason = "";
    const checkUrgency = urgency === "High" && !reason;
    return { name, budget, urgency, reason, checkUrgency, topic: answer.topic, wants: capital(text(answer.wants).replace(/^to /i, "")), nextStep: answer.nextStep, removed };
  }

  const api = { MAX_MESSAGE, TOPICS, URGENCY, NEXT_STEPS, contact, numbers, layOut, replyProblems, isComplete, trust };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Enquiry = api;
})(typeof window !== "undefined" ? window : globalThis);
