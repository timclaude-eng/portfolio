// The rules of the app: what a good clothing listing needs, and the prompt sent to the AI.
// To change what gets checked, edit CHECKS. No page code here, so it can be tested alone.
(function (root) {
  "use strict";

  // Which measurements matter for each type of clothing.
  const MEASUREMENTS = {
    top: [["chest", "Chest, armpit to armpit"], ["length", "Length, shoulder to hem"]],
    bottom: [["waist", "Waist, laid flat"], ["length", "Length, waist to hem"]],
    dress: [["chest", "Chest, armpit to armpit"], ["waist", "Waist, laid flat"], ["length", "Length, shoulder to hem"]],
  };

  // Smallest and largest believable size in cm for adult clothes, laid flat.
  // These are starting guesses. Adjust them after measuring real clothes.
  const LIMITS = {
    top: { chest: [30, 90], length: [35, 130] },
    bottom: { waist: [25, 80], length: [20, 130] },
    dress: { chest: [30, 90], waist: [25, 80], length: [60, 180] },
  };

  const text = (v) => String(v == null ? "" : v).trim();
  const isSize = (v) => Number(text(v)) > 0;
  const measurementsFor = (l) => MEASUREMENTS[l.type] || MEASUREMENTS.top;

  const CHECKS = [
    { id: "measurements", label: "Measurements in cm", ask: "What are the measurements in cm? One shop's M can be another shop's L.",
      ok: (l) => measurementsFor(l).every(([key]) => isSize(l[key])) },
    { id: "fabric", label: "Fabric", ask: "What is it made of? Check the label inside.",
      ok: (l) => text(l.fabric) !== "" },
    { id: "fit", label: "Fit", ask: "Is it loose, regular or tight?",
      ok: (l) => text(l.fit) !== "" },
    { id: "options", label: "Colours and sizes", ask: "Which colours and sizes can buyers choose?",
      ok: (l) => text(l.colours) !== "" && text(l.sizes) !== "" },
    { id: "condition", label: "Condition", ask: "Is it new or used? If it's used, describe any flaws, or write \"none\".",
      ok: (l) => l.condition === "new" || (l.condition === "used" && text(l.flaws) !== "") },
    { id: "delivery", label: "Delivery and returns", ask: "How long does delivery take, and can buyers return it?",
      ok: (l) => text(l.delivery) !== "" && text(l.returns) !== "" },
  ];

  const check = (listing) => CHECKS.map((c) => ({ id: c.id, label: c.label, ask: c.ask, ok: c.ok(listing) }));

  // Warnings don't fail a check, because children's and unusual clothes can be outside the limits.
  function measurementWarnings(l) {
    const limits = LIMITS[l.type] || LIMITS.top;
    const out = [];
    for (const [key] of measurementsFor(l)) {
      if (!isSize(l[key])) continue;
      const [min, max] = limits[key];
      const size = Number(text(l[key]));
      const name = key[0].toUpperCase() + key.slice(1);
      if (size < min) out.push({ key, text: `${name}: ${size} cm looks too small for adult clothes. Did you measure in inches?` });
      if (size > max) out.push({ key, text: `${name}: ${size} cm looks too big. ${key === "length" ? "Check the number." : "Measure across it laid flat, not all the way around."}` });
    }
    return out;
  }

  function facts(l) {
    const out = [];
    const add = (label, value) => { if (text(value)) out.push(`${label}: ${text(value)}`); };
    add("Item", l.item);
    add("Brand", l.brand);
    for (const [key, label] of measurementsFor(l)) if (isSize(l[key])) add(label, `${text(l[key])} cm`);
    add("Fabric", l.fabric);
    add("Fit", l.fit);
    add("Colours", l.colours);
    add("Sizes", l.sizes);
    add("Condition", l.condition);
    if (l.condition === "used") add("Flaws", l.flaws);
    add("Delivery", l.delivery);
    add("Returns", l.returns);
    add("Other details", l.notes);
    return out;
  }

  function buildPrompt(listing) {
    const missing = check(listing).filter((c) => !c.ok).map((c) => c.label.toLowerCase());
    return [
      "Write an online shop listing for this item of clothing.",
      "",
      "Facts from the seller:",
      ...facts(listing).map((f) => `- ${f}`),
      "",
      "Rules:",
      "- Use only the facts above. Never guess or add a detail, such as a material, size or feature.",
      ...(missing.length ? [`- These details are missing or incomplete: ${missing.join(", ")}. Don't fill them in. List them at the end under "Ask the seller".`] : []),
      "- Mention every flaw honestly.",
      "- Use short, plain sentences. No hype, such as \"must-have\" or \"best quality\".",
      "",
      "Give me:",
      "1. A title of 60 characters or fewer.",
      "2. A description of 2 to 3 sentences.",
      "3. A bullet list of the details, with measurements in cm.",
    ].join("\n");
  }

  const api = { MEASUREMENTS, check, measurementWarnings, facts, buildPrompt };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Listing = api;
})(typeof window !== "undefined" ? window : globalThis);
