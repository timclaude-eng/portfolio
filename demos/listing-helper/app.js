(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const form = $("form");
  const KEY = "listing-helper-draft";
  const EXAMPLE = {
    item: "Linen shirt", type: "top", chest: "", length: "", fabric: "100% linen", fit: "Loose", colours: "White",
    sizes: "M", condition: "used", flaws: "", delivery: "2-3 days", returns: "Within 7 days", brand: "", notes: "Two chest pockets",
  };

  const listing = () => Object.fromEntries(new FormData(form));

  function update() {
    const l = listing();
    const wanted = new Map(Listing.MEASUREMENTS[l.type]);
    for (const field of form.querySelectorAll("[data-measure]")) {
      const label = wanted.get(field.dataset.measure);
      field.hidden = !label;
      if (label) field.querySelector("span").textContent = `${label} (cm)`;
    }
    $("flaws").hidden = l.condition !== "used";

    const results = Listing.check(l);
    const missing = results.filter((c) => !c.ok).length;
    $("score").textContent = missing ? `${missing} of ${results.length} still missing` : "Nothing missing";
    $("checks").replaceChildren(...results.map((c) => {
      const li = document.createElement("li");
      const mark = document.createElement("div");
      const body = document.createElement("div");
      const name = document.createElement("strong");
      li.className = c.ok ? "ok" : "";
      mark.className = "mark";
      mark.setAttribute("role", "img");
      mark.setAttribute("aria-label", c.ok ? "Done" : "Missing");
      name.textContent = c.label;
      body.append(name);
      if (!c.ok) {
        const ask = document.createElement("span");
        ask.className = "ask";
        ask.textContent = c.ask;
        body.append(ask);
      }
      li.append(mark, body);
      return li;
    }));
    $("prompt").textContent = Listing.buildPrompt(l);
    $("copied").textContent = "";
    // Private browsing can block storage. The app still works, it just won't remember the draft.
    try { localStorage.setItem(KEY, JSON.stringify(l)); } catch (e) { /* not saved */ }
  }

  function fill(values) {
    form.reset();
    for (const [name, value] of Object.entries(values)) {
      // namedItem, because form.elements.item and .length are built-ins, not our fields.
      const field = form.elements.namedItem(name);
      if (field) field.value = value;
    }
    update();
  }

  form.addEventListener("input", update);
  form.addEventListener("submit", (e) => e.preventDefault());
  $("example").addEventListener("click", () => fill(EXAMPLE));
  $("clear").addEventListener("click", () => fill({}));
  $("copy").addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText($("prompt").textContent);
      $("copied").textContent = "Copied. Paste it into ChatGPT or Claude.";
    } catch (e) {
      getSelection().selectAllChildren($("prompt"));
      $("copied").textContent = "Couldn't copy automatically. The prompt is selected, so press Ctrl+C.";
    }
  });

  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { /* start empty */ }
  fill(saved);
})();
