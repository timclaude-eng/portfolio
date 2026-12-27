(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const input = $("message-in");
  let busy = false;

  function clearResult() {
    $("filled").hidden = true;
    $("empty").hidden = false;
    $("status").textContent = "";
  }

  function update() {
    const message = input.value;
    $("read").disabled = busy || !message.trim();
    for (const button of $("samples").children) {
      button.disabled = busy;
      button.setAttribute("aria-pressed", String(Samples.SAMPLES[button.dataset.index].message === message));
    }
  }

  function row(label, value, { className = "", quote = "" } = {}) {
    const tr = $("details").insertRow();
    const th = document.createElement("th");
    th.scope = "row";
    th.textContent = label;
    tr.append(th);
    const td = tr.insertCell();
    td.textContent = value || "Not given";
    td.className = value ? className : "none";
    if (quote) {
      const q = document.createElement("q");
      q.textContent = quote;
      td.append(q);
    }
  }

  function show(r) {
    $("wants").textContent = r.wants;
    $("details").replaceChildren();
    row("Next step", r.nextStep);
    row("Urgency", r.urgency, { className: r.urgency === "High" ? "high" : "", quote: r.reason });
    row("About", r.topic);
    row("Name", r.name);
    row("Budget", r.budget);
    row("Email", r.email);
    row("Phone", r.phone);

    $("draft").hidden = false;
    $("reply").value = r.reply;
    showWarnings(r.warnings);
    $("copied").textContent = "";
    const notes = [];
    if (r.rewritten) notes.push("The first draft broke a rule, such as promising something, so it was rewritten.");
    if (r.removed.length) notes.push(`Removed because the message doesn't back it up: ${r.removed.join("; ")}.`);
    if (r.checkUrgency) notes.push("The AI marked this urgent without quoting why, so check the message.");
    $("checked").textContent = notes.join(" ") || "The checks found no invented numbers or promises. They can miss things, so read the reply before you send it.";
    $("empty").hidden = true;
    $("filled").hidden = false;
  }

  function showWarnings(warnings) {
    $("warnings").replaceChildren(...warnings.map((w) => {
      const li = document.createElement("li");
      li.textContent = w;
      return li;
    }));
    $("warnings").hidden = !warnings.length;
  }

  // Without the AI, plain code can still find how to contact the customer.
  function showByHand(message) {
    const { email, phone } = Enquiry.contact(message);
    $("wants").textContent = "Needs a person to read it";
    $("details").replaceChildren();
    row("Email", email);
    row("Phone", phone);
    $("draft").hidden = true;
    $("checked").textContent = "Only the contact details were found, without AI.";
    $("empty").hidden = true;
    $("filled").hidden = false;
  }

  $("samples").append(...Samples.SAMPLES.slice(0, 5).map((s, i) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "small-button";
    button.dataset.index = i;
    button.textContent = s.label;
    button.addEventListener("click", () => { input.value = s.message; clearResult(); update(); });
    return button;
  }));

  input.addEventListener("input", () => { clearResult(); update(); }); // the old result is about the old message

  // The same checks run on your own edits, so a promise you add is pointed out too.
  $("reply").addEventListener("input", () => {
    showWarnings(Enquiry.replyProblems(input.value, $("reply").value));
    $("copied").textContent = "";
  });

  $("copy").addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText($("reply").value);
      $("copied").textContent = "Reply copied.";
    } catch (e) {
      $("reply").select();
      $("copied").textContent = "Couldn't copy automatically. The text is selected, so press Ctrl+C.";
    }
  });

  $("form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const message = input.value.trim();
    if (busy || !message) return;
    busy = true;
    clearResult();
    input.readOnly = true;
    update();
    $("status").textContent = "Reading the message and checking the reply...";
    let status = "";
    try {
      const res = await fetch(window.ENQUIRY_SERVER, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ message }),
        signal: AbortSignal.timeout(60000),
      });
      const data = await res.json();
      if (res.ok) { show(data); status = "Done. Check the details and the draft reply."; }
      else { showByHand(message); status = data.error; }
    } catch (err) {
      showByHand(message);
      status = "Couldn't reach the AI. Check your connection and try again.";
    }
    busy = false;
    input.readOnly = false;
    update();
    $("status").textContent = status;
    // On a phone the result is below the form, so bring it into view.
    if (matchMedia("(max-width: 760px)").matches) $("result").scrollIntoView();
  });

  update();
})();
