(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const form = $("form");
  const KEY = "listing-helper-draft";
  const EXAMPLE = {
    item: "Linen shirt", type: "top", chest: "", length: "", fabric: "100% linen", fit: "Loose", colours: "White",
    sizes: "M", condition: "used", flaws: "", delivery: "2-3 days", returns: "Within 7 days", brand: "", notes: "Two chest pockets",
  };

  let busy = false;
  let written = null; // the last AI draft and the answers it was written from

  const listing = () => Object.fromEntries(new FormData(form));

  function showChecks(l) {
    const wanted = new Map(Listing.MEASUREMENTS[l.type]);
    for (const field of form.querySelectorAll("[data-measure]")) {
      const label = wanted.get(field.dataset.measure);
      field.hidden = !label;
      if (label) field.querySelector("span").textContent = `${label} (cm)`;
    }
    $("flaws").hidden = l.condition !== "used";

    const results = Listing.check(l);
    const missing = results.filter((c) => !c.ok).length;
    // Wait until the seller leaves the box, so it doesn't warn halfway through typing "52".
    const typing = document.activeElement && document.activeElement.name;
    const warnings = Listing.measurementWarnings(l).filter((w) => w.key !== typing);
    $("score").textContent = missing ? `${missing} of ${results.length} still missing`
      : warnings.length ? "Nothing missing, but check the measurements" : "Nothing missing";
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
      if (c.id === "measurements") {
        for (const w of warnings) {
          const note = document.createElement("span");
          note.className = "warn";
          note.textContent = w.text;
          body.append(note);
        }
        if (c.ok && warnings.length) {
          li.className = "unsure";
          mark.setAttribute("aria-label", "Check this");
        }
      }
      li.append(mark, body);
      return li;
    }));
  }

  function update() {
    const l = listing();
    showChecks(l);
    $("prompt").textContent = Listing.buildPrompt(l);
    $("copied").textContent = "";
    $("write").disabled = busy || !l.item.trim();
    if (!busy) $("status").textContent = l.item.trim() ? (written ? "You've changed the details since this was written." : "") : "Add the item name first.";
    save(l);
  }

  // Private browsing can block storage. The app still works, it just won't remember the draft.
  function save(l) {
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

  form.addEventListener("input", (e) => {
    if (e.target.name === "price") save(listing()); // the price changes nothing on screen
    else update();
  });
  form.addEventListener("focusout", () => setTimeout(() => showChecks(listing()))); // after focus has moved
  form.addEventListener("submit", (e) => e.preventDefault());
  $("example").addEventListener("click", () => { clearResult(); fill(EXAMPLE); });
  $("clear").addEventListener("click", () => { clearResult(); fill({}); });
  async function copy(source, message, success) {
    try {
      await navigator.clipboard.writeText(source.textContent);
      message.textContent = success;
    } catch (e) {
      getSelection().selectAllChildren(source);
      message.textContent = "Couldn't copy automatically. The text is selected, so press Ctrl+C.";
    }
  }
  $("copy").addEventListener("click", () => copy($("prompt"), $("copied"), "Copied. Paste it into ChatGPT or Claude."));
  $("copylisting").addEventListener("click", () => copy($("result"), $("status"), "Listing copied."));

  function clearResult() {
    written = null;
    for (const id of ["result", "warnings", "copylisting", "shopify", "shopifynote"]) $(id).hidden = true;
  }

  $("write").addEventListener("click", async () => {
    busy = true;
    clearResult();
    $("write").disabled = true;
    $("status").textContent = "Writing and checking your listing...";
    let message;
    const sent = listing();
    try {
      const res = await fetch(window.LISTING_SERVER, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(sent),
        signal: AbortSignal.timeout(60000),
      });
      const data = await res.json();
      if (!res.ok) message = data.error;
      else {
        $("result").textContent = `${data.title}\n\n${data.description}\n\n${data.details.map((d) => `- ${d}`).join("\n")}`;
        $("warnings").replaceChildren(...data.warnings.map((w) => { const li = document.createElement("li"); li.textContent = w; return li; }));
        $("warnings").hidden = !data.warnings.length;
        for (const id of ["result", "copylisting", "shopify", "shopifynote"]) $(id).hidden = false;
        written = { draft: data, listing: sent };
        message = data.warnings.length ? "Check these before you post:"
          : data.rewritten ? "The first draft had a problem, so it was rewritten. The check found nothing wrong with this one."
          : "The check found no made-up details.";
      }
    } catch (e) {
      message = "Couldn't reach the AI. Check your connection, or use the prompt below.";
    }
    busy = false;
    $("write").disabled = !listing().item.trim();
    $("status").textContent = message;
  });

  $("shopify").addEventListener("click", () => {
    // The price isn't part of the written listing, so use the latest one.
    const csv = Shopify.toCsv(written.draft, { ...written.listing, price: listing().price });
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `${Shopify.handle(written.draft.title)}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });

  if (window.LISTING_SERVER) {
    $("writer").hidden = false;
    $("prompttitle").textContent = "Or use your own AI";
    $("privacy").textContent = "Your answers are saved in this browser. They're sent to Cloudflare's AI only when you choose Write my listing.";
  }

  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { /* start empty */ }
  fill(saved);
})();
