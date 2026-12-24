(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const MAX_CELLS = 500;
  const files = { orders: null, events: null };
  let problems = [];

  function el(tag, text, className) {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text; // CSV content is never treated as HTML
    if (className) node.className = className;
    return node;
  }
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

  function describe(r) {
    const parts = [];
    if (r.status === "missing") parts.push("Missing");
    if (r.status === "duplicate") parts.push(`Counted ${r.conversions.length} times`);
    if (r.wrongValue) parts.push("Value differs");
    return parts.join(", ");
  }

  function advice(g) {
    const rate = `${g.missing} of ${g.total} orders are missing`;
    if (g.field === "consent") {
      return [`Consent "${g.value}": ${rate}.`, "This may be your consent settings working as intended. Confirm that before treating it as a bug."];
    }
    return [`Paid with ${g.value}: ${rate}.`, "Some payment methods redirect customers, who may never return to the page that sends the event. Place a test order this way and see whether it arrives."];
  }

  function render(ordersText, eventsText) {
    const orders = Reconcile.readOrders(ordersText);
    if (!orders.length) throw new Error("The orders file has no orders in it.");
    const r = Reconcile.reconcile(orders, Reconcile.readEvents(eventsText));
    problems = r.results.filter((x) => x.status !== "tracked" || x.wrongValue);

    $("headline").textContent = `${plural(r.missing, "order was", "orders were")} never tracked`;
    $("grid").replaceChildren(...r.results.slice(0, MAX_CELLS).map((x) => el("i", undefined, x.status)));
    $("grid").setAttribute("aria-label", `${r.orders} orders: ${r.missing} missing, ${r.duplicateOrders} counted more than once`);
    $("gridnote").hidden = r.orders <= MAX_CELLS;
    $("gridnote").textContent = `Showing the first ${MAX_CELLS} of ${r.orders} orders. The numbers below cover all of them.`;

    $("sum").replaceChildren(...[
      ["Orders", r.orders],
      ["Never tracked", `-${r.missing}`],
      ["Extra counts from duplicates", `+${r.extraConversions}`],
      ["Events with no matching order", `+${r.unmatched.length}`],
      ["Conversions reported", r.reported],
    ].map(([label, n]) => { const tr = el("tr"); tr.append(el("td", label), el("td", String(n))); return tr; }));
    $("values").textContent = r.wrongValue
      ? `${plural(r.wrongValue, "tracked order has", "tracked orders have")} a different value or currency from the store. Check whether shipping, tax or discounts are left out.`
      : "";

    const leads = r.patterns.map(advice);
    if (r.duplicateOrders) leads.push([`${plural(r.duplicateOrders, "order was", "orders were")} counted more than once.`, "Each has events with different or no event IDs. Browser and server events for the same purchase should send the same ID."]);
    if (!leads.length) leads.push(["No clear pattern found.", "Check the listed orders one by one."]);
    $("leads").replaceChildren(...leads.map(([title, text]) => { const li = el("li"); li.append(el("strong", title), document.createTextNode(` ${text}`)); return li; }));

    $("rows").replaceChildren(...problems.map((x) => {
      const tr = el("tr");
      tr.append(...cells(x).map((v) => el("td", v)));
      return tr;
    }));
  }

  function cells(x) {
    const money = (n) => (n === null ? "" : n.toFixed(2));
    return [x.order.id, describe(x), money(x.order.total), x.conversions.map((c) => money(c.value)).join(" / "), x.order.payment, x.order.consent];
  }

  function show(ordersText, eventsText, message) {
    try {
      render(ordersText, eventsText);
      $("report").hidden = false;
      $("message").className = "";
      $("message").textContent = message;
    } catch (err) {
      $("report").hidden = true;
      $("message").className = "error";
      $("message").textContent = err.message;
    }
  }

  function sample() {
    files.orders = files.events = null;
    $("orders").value = $("events").value = "";
    $("reset").hidden = true;
    show(SampleData.orders, SampleData.events, "");
  }

  for (const key of ["orders", "events"]) {
    $(key).addEventListener("change", async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      files[key] = await file.text();
      $("reset").hidden = false;
      if (files.orders !== null && files.events !== null) show(files.orders, files.events, "Showing your files.");
      else {
        $("report").hidden = true;
        $("message").className = "";
        $("message").textContent = `Now add the ${key === "orders" ? "tracking events" : "orders"} file.`;
      }
    });
  }
  $("reset").addEventListener("click", sample);

  $("download").addEventListener("click", () => {
    // Prefix cells a spreadsheet would run as a formula.
    const safe = (v) => `"${String(v).replace(/^[=+\-@\t\r]/, "'$&").replace(/"/g, '""')}"`;
    const lines = [["order", "problem", "order_total", "tracked_value", "payment", "consent"], ...problems.map(cells)];
    const url = URL.createObjectURL(new Blob([lines.map((l) => l.map(safe).join(",")).join("\n")], { type: "text/csv" }));
    const a = el("a");
    a.href = url; a.download = "orders-to-check.csv"; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });

  sample();
})();
