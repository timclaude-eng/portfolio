(function () {
  "use strict";
  const KEY = "stock-tracker";
  const $ = (id) => document.getElementById(id);
  const el = (tag, text, className) => {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (className) node.className = className;
    return node;
  };
  let state, isSample;
  let editing = null; // the product being edited in the list

  function load() {
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(KEY)); } catch (e) { /* unreadable or blocked: use the sample */ }
    if (saved && Array.isArray(saved.products) && Array.isArray(saved.history)) {
      isSample = false;
      state = saved;
    } else {
      isSample = true;
      state = Stock.sample();
    }
  }

  // The sample is never saved, so it can't get mixed up with real stock.
  function save() {
    if (isSample) return true;
    try { localStorage.setItem(KEY, JSON.stringify(state)); return true; } catch (e) { return false; }
  }

  // Runs a change, then says what happened. A failed change leaves the stock as it was.
  function apply(change, box, done) {
    try {
      state = change(state);
      editing = null;
      box.className = "";
      box.textContent = save() ? done(state) : "This browser won't save your changes. Download the spreadsheet before you close the page.";
      render();
      return true;
    } catch (err) {
      box.className = "error";
      box.textContent = err.message;
      return false;
    }
  }

  const stockOf = (s, id) => s.products.find((p) => p.id === id);
  const nowHave = (id) => (s) => `Saved. ${stockOf(s, id).name}: ${stockOf(s, id).quantity} in stock.`;

  // Replaces a product's row while it's being edited.
  function editRow(p) {
    const li = el("li", undefined, "editing");
    const form = el("form", undefined, "fields");
    form.noValidate = true;
    const field = (label, name, value, type) => {
      const wrap = el("label", label, "field");
      const input = el("input");
      Object.assign(input, { name, type, value });
      if (type === "number") { input.min = 0; input.inputMode = "numeric"; } else input.maxLength = 80;
      wrap.append(input);
      return wrap;
    };
    const problem = el("p");
    problem.setAttribute("role", "status");
    const cancel = el("button", "Cancel", "small-button");
    cancel.type = "button";
    cancel.addEventListener("click", () => { editing = null; render(); focusOn(`edit-${p.id}`); });
    form.append(field("Name", "name", p.name, "text"), field("Reorder at", "reorderAt", p.reorderAt, "number"), el("button", "Save", "button"), cancel);
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const values = Object.fromEntries(new FormData(form));
      if (!apply((s) => Stock.editProduct(s, p.id, values), problem, () => `${values.name.trim()} saved.`)) return;
      $("message").className = "";
      $("message").textContent = problem.textContent;
      focusOn(`edit-${p.id}`);
    });
    li.append(form, problem, el("p", "To change how many are in stock, record a count at the top.", "small soft"));
    return li;
  }

  function focusOn(key) {
    const node = document.querySelector(`[data-key="${key}"]`);
    if (node) node.focus();
  }

  function render() {
    const items = Stock.summary(state);
    const order = items.filter((p) => p.status !== "ok");
    $("headline").textContent = !items.length ? "Add your first product" : order.length
      ? `${order.length} ${order.length === 1 ? "product needs" : "products need"} reordering` : "Nothing needs reordering";
    $("toorder").textContent = order.map((p) => `${p.name} (${p.quantity} left)`).join(", ");
    $("noticetext").textContent = isSample ? "You're trying the app with sample data. Changes to it reset when you refresh the page." : items.length ? "" : "Or look around with sample data first.";
    $("switch").textContent = isSample ? "Start with my own stock" : "Show the sample";
    $("notice").hidden = !isSample && (items.length > 0 || state.history.length > 0);

    const select = $("record").elements.productId;
    const chosen = select.value;
    select.replaceChildren(...items.map((p) => { const o = el("option", p.name); o.value = p.id; return o; }));
    if (items.some((p) => String(p.id) === chosen)) select.value = chosen;
    $("recordbox").hidden = $("download").hidden = !items.length;
    $("historybox").hidden = !state.history.length;

    const focused = document.activeElement && document.activeElement.dataset.key;
    $("list").replaceChildren(...items.map((p) => {
      if (p.id === editing) return editRow(p);
      const li = el("li", undefined, p.status);
      const status = el("div", undefined, "state");
      status.append(el("b", { out: "Out of stock", low: "Reorder now", ok: "OK" }[p.status]));
      status.append(p.daysLeft === null ? `Reorder at ${p.reorderAt}` : p.daysLeft < 1 ? "Less than a day left" : `About ${p.daysLeft} ${p.daysLeft === 1 ? "day" : "days"} left`);
      const qty = el("div", p.quantity, "qty");
      qty.setAttribute("aria-label", `${p.quantity} in stock`);
      const buttons = el("div", undefined, "buttons");
      const sell = el("button", "Sell 1", "small-button");
      sell.disabled = p.quantity === 0;
      sell.dataset.key = `sell-${p.id}`;
      sell.setAttribute("aria-label", `Sell 1 ${p.name}`);
      sell.addEventListener("click", () => apply((s) => Stock.record(s, { productId: p.id, type: "sold", amount: 1 }), $("message"), nowHave(p.id)));
      const remove = el("button", "Remove", "small-button quiet");
      remove.setAttribute("aria-label", `Remove ${p.name}`);
      remove.addEventListener("click", () => apply((s) => Stock.removeProduct(s, p.id), $("message"), () => `${p.name} removed. Use Undo last change to bring it back.`));
      const edit = el("button", "Edit", "small-button");
      edit.dataset.key = `edit-${p.id}`;
      edit.setAttribute("aria-label", `Edit ${p.name}`);
      edit.addEventListener("click", () => { editing = p.id; render(); $("list").querySelector(".editing input").focus(); });
      buttons.append(sell, edit, remove);
      li.append(el("strong", p.name), qty, status, buttons);
      return li;
    }));
    // The list was rebuilt, so put keyboard focus back on the same button.
    if (focused) focusOn(focused);

    const words = {
      added: (h) => `${h.name} added with ${h.after}`, removed: (h) => `${h.name} removed`,
      edited: (h) => (h.name !== h.before.name ? `${h.before.name} renamed to ${h.name}${h.reorderAt !== h.before.reorderAt ? `, reorder at ${h.reorderAt}` : ""}` : `${h.name}: reorder at ${h.reorderAt}, was ${h.before.reorderAt}`),
      sold: (h) => `${h.name}: sold ${-h.change}, ${h.after} left`, received: (h) => `${h.name}: received ${h.change}, now ${h.after}`,
      counted: (h) => `${h.name}: counted ${h.after}${h.change ? ` (${h.change > 0 ? "+" : ""}${h.change})` : ", no change"}`,
    };
    $("log").replaceChildren(...state.history.slice(-8).reverse().map((h) => {
      const li = el("li");
      const time = el("time", new Date(h.at).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }));
      time.dateTime = new Date(h.at).toISOString();
      li.append(el("span", words[h.type](h)), time);
      return li;
    }));
  }

  $("record").addEventListener("submit", (e) => {
    e.preventDefault();
    const f = e.target.elements;
    const productId = Number(f.productId.value);
    if (apply((s) => Stock.record(s, { productId, type: f.type.value, amount: f.amount.value }), $("message"), nowHave(productId))) f.amount.value = f.type.value === "counted" ? "" : "1";
  });
  $("record").elements.type.addEventListener("change", (e) => {
    const counting = e.target.value === "counted";
    $("amountlabel").textContent = counting ? "On the shelf" : "How many";
    $("record").elements.amount.value = counting ? "" : "1";
  });
  $("add").addEventListener("submit", (e) => {
    e.preventDefault();
    const values = Object.fromEntries(new FormData(e.target));
    if (apply((s) => Stock.addProduct(s, values), $("addmessage"), () => `${values.name.trim()} added.`)) {
      e.target.reset();
      e.target.elements.namedItem("name").focus();
    }
  });
  $("undo").addEventListener("click", () => apply(Stock.undo, $("message"), () => "Last change undone."));
  $("switch").addEventListener("click", () => {
    isSample = !isSample;
    editing = null;
    state = isSample ? Stock.sample() : Stock.empty();
    $("message").textContent = $("addmessage").textContent = "";
    if (!isSample) { $("addbox").open = true; save(); }
    render();
    if (!isSample) $("add").elements.namedItem("name").focus();
  });
  $("download").addEventListener("click", () => {
    const url = URL.createObjectURL(new Blob(["\uFEFF" + Stock.toCsv(state)], { type: "text/csv" }));
    const a = el("a");
    a.href = url;
    a.download = "stock.csv";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  // Another tab changed the stock, so show its version instead of overwriting it.
  window.addEventListener("storage", (e) => { if (e.key === KEY) { editing = null; load(); render(); } });

  load();
  if (!isSample && !state.products.length) $("addbox").open = true;
  render();
})();
