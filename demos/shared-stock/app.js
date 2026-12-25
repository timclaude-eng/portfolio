(function () {
  "use strict";
  const POLL = 5000;
  const PEOPLE = { manager: "Maya", staff: "Sam" };
  const $ = (id) => document.getElementById(id);
  const el = (tag, text, className) => {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (className) node.className = className;
    return node;
  };

  // The shop is in the part of the address after #, which browsers don't send to the web server.
  // The sign-in is kept per tab, so two tabs can be two different people.
  const address = new URLSearchParams(location.hash.slice(1));
  let shop = address.get("shop");
  let session = null;
  let data = null;
  let editing = null; // the product being edited in the list
  let busy = false; // a change is being saved
  let saves = 0; // so an update that was requested before a save can't overwrite it

  const memory = {
    get() { try { const s = JSON.parse(sessionStorage.getItem("shared-stock")); return s && s.shop === shop ? s : null; } catch (e) { return null; } },
    set(s) { try { s ? sessionStorage.setItem("shared-stock", JSON.stringify(s)) : sessionStorage.removeItem("shared-stock"); } catch (e) { /* blocked: sign-in lasts until refresh */ } },
  };

  async function call(method, path, body) {
    const headers = {};
    if (body) headers["Content-Type"] = "application/json";
    if (session) headers.Authorization = `Bearer ${session.token}`;
    let response;
    try {
      response = await fetch(window.STOCK_SERVER + path, { method, headers, body: body && JSON.stringify(body), signal: AbortSignal.timeout(15000) });
    } catch (e) {
      throw new Error("Can't reach the stock server. Check your connection. Look at the latest changes before you try again.");
    }
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw Object.assign(new Error(result.error || "Something went wrong. Try again."), { status: response.status });
    return result;
  }

  function say(box, text, className = "") {
    box.className = className;
    box.textContent = text;
  }

  function showStart(message = "") {
    session = data = null;
    $("shop").hidden = true;
    $("start").hidden = false;
    const ready = Boolean(window.STOCK_SERVER);
    $("intro").textContent = shop ? "You've been sent a link to a demo shop. Choose who to be." : "Everyone sees the same numbers, and every change shows who made it. Managers can do more than staff. No sign-up needed.";
    document.querySelectorAll("[data-role]").forEach((b) => { b.disabled = !ready; });
    say($("startmessage"), ready ? message : "This demo isn't running yet. Please check back soon.", message ? "error" : "");
  }

  // Errors that mean the shop is gone send people back to the start. Others are shown where they happened.
  function failed(err, box) {
    if (err.status === 401 || (err.status === 404 && !session)) {
      shop = null;
      memory.set(null);
      history.replaceState(null, "", location.pathname);
      showStart(err.message);
    } else say(box, err.message, "error");
  }

  async function signIn(role) {
    const buttons = [...document.querySelectorAll("[data-role]"), $("switch")];
    buttons.forEach((b) => { b.disabled = true; });
    say($("startmessage"), shop ? "Opening the shop…" : "Setting up your shop…");
    const previous = session;
    try {
      session = null;
      saves++;
      if (!shop) shop = (await call("POST", "/shops")).shop;
      session = { ...(await call("POST", "/sessions", { shop, role })), shop };
      data = await call("GET", "/stock");
      memory.set(session);
      history.replaceState(null, "", `#shop=${shop}`);
      editing = null;
      say($("message"), "");
      render();
    } catch (err) {
      session = previous;
      failed(err, previous ? $("message") : $("startmessage"));
    }
    buttons.forEach((b) => { b.disabled = false; });
  }

  // Saves a change, then shows the stock as the server has it now, including other people's changes.
  async function save(method, path, body, box, done) {
    if (busy) return false;
    busy = true;
    saves++;
    say(box, "Saving…");
    try {
      data = await call(method, path, body);
      editing = null;
      say(box, done(data));
      return true;
    } catch (err) {
      failed(err, box);
      if (session && (err.status === 409 || err.status === 404)) data = await call("GET", "/stock").catch(() => data);
      return false;
    } finally {
      busy = false;
      if (session) render();
    }
  }

  async function refresh() {
    if (!session || busy || editing || document.hidden) return;
    const started = saves;
    try {
      const fresh = await call("GET", "/stock");
      if (started !== saves || editing || !session) return;
      const same = JSON.stringify(fresh) === JSON.stringify(data);
      const last = data.changes.length ? data.changes[0].id : 0;
      const news = fresh.changes.find((c) => c.id > last && c.person !== session.name);
      data = fresh;
      if (news) say($("message"), `${news.person} just made a change. ${describe(news)}.`);
      else if ($("message").dataset.offline) say($("message"), "");
      delete $("message").dataset.offline;
      if (!same) render();
    } catch (err) {
      if (started !== saves) return;
      if (err.status === 401) return failed(err, $("message"));
      say($("message"), "Can't get updates right now, so these numbers may be out of date.", "error");
      $("message").dataset.offline = "1";
    }
  }

  function describe(c) {
    switch (c.type) {
      case "added": return `${c.name}: added with ${c.after}`;
      case "removed": return `${c.name}: removed`;
      case "restored": return `${c.name}: put back`;
      case "edited": return `${c.name}: ${c.note}`;
      case "sold": return `${c.name}: sold ${-c.change}, ${c.after} left`;
      case "received": return `${c.name}: received ${c.change}, now ${c.after}`;
      default: return `${c.name}: counted ${c.after}${c.change ? ` (${c.change > 0 ? "+" : ""}${c.change})` : ", no change"}`;
    }
  }

  const nowHave = (id) => (d) => { const p = d.products.find((x) => x.id === id); return `Saved. ${p.name}: ${p.quantity} in stock.`; };
  function focusOn(key) {
    const node = document.querySelector(`[data-key="${key}"]`);
    if (node) node.focus();
  }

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
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const values = Object.fromEntries(new FormData(form));
      if (!await save("PATCH", `/products/${p.id}`, values, problem, () => "")) return;
      say($("message"), `${values.name.trim()} saved.`);
      focusOn(`edit-${p.id}`);
    });
    li.append(form, problem, el("p", "To change how many are in stock, record a count at the top.", "small soft"));
    return li;
  }

  function row(p, manager) {
    if (p.id === editing) return $("list").querySelector(".editing") || editRow(p); // keep what's been typed
    const li = el("li", undefined, p.status);
    const status = el("div", undefined, "state");
    status.append(el("b", { out: "Out of stock", low: "Reorder now", ok: "OK" }[p.status]));
    status.append(p.daysLeft === null ? `Reorder at ${p.reorderAt}` : p.daysLeft < 1 ? "Less than a day left" : `About ${p.daysLeft} ${p.daysLeft === 1 ? "day" : "days"} left`);
    const qty = el("div", p.quantity, "qty");
    qty.setAttribute("aria-label", `${p.quantity} in stock`);
    const buttons = el("div", undefined, "buttons");
    const button = (text, key, className, onClick) => {
      const b = el("button", text, className);
      b.type = "button";
      b.dataset.key = `${key}-${p.id}`;
      b.setAttribute("aria-label", `${text} ${p.name}`);
      b.addEventListener("click", onClick);
      buttons.append(b);
      return b;
    };
    button("Sell 1", "sell", "small-button", () => save("POST", "/changes", { productId: p.id, type: "sold", amount: 1 }, $("message"), nowHave(p.id))).disabled = p.quantity === 0;
    if (manager) {
      button("Edit", "edit", "small-button", () => { editing = p.id; render(); $("list").querySelector(".editing input").focus(); });
      button("Remove", "remove", "small-button quiet", async () => {
        if (!await save("DELETE", `/products/${p.id}`, undefined, $("message"), () => `${p.name} removed. `)) return;
        const back = el("button", "Put it back", "small-button");
        back.type = "button";
        back.addEventListener("click", () => save("POST", `/products/${p.id}/restore`, undefined, $("message"), () => `${p.name} is back in the list.`));
        $("message").append(back);
        back.focus();
      });
    }
    li.append(el("strong", p.name), qty, status, buttons);
    return li;
  }

  function options(select, items) {
    // Rebuilding a menu closes it, so leave it alone unless the choices changed.
    if (JSON.stringify(items.map(([v, label]) => [String(v), label])) === JSON.stringify([...select.options].map((o) => [o.value, o.text]))) return;
    const chosen = select.value;
    select.replaceChildren(...items.map(([value, label]) => { const o = el("option", label); o.value = value; return o; }));
    if (items.some(([v]) => String(v) === chosen)) select.value = chosen;
  }

  function render() {
    $("start").hidden = true;
    $("shop").hidden = false;
    const { products, changes } = data;
    const manager = data.me.role === "manager";
    const other = manager ? "staff" : "manager";
    const order = products.filter((p) => p.status !== "ok");
    $("headline").textContent = !products.length ? "No products yet" : order.length
      ? `${order.length} ${order.length === 1 ? "product needs" : "products need"} reordering` : "Nothing needs reordering";
    $("toorder").textContent = order.map((p) => `${p.name} (${p.quantity} left)`).join(", ");
    $("whoami").textContent = manager ? "You're Maya, the manager. You can change everything." : "You're Sam. You can record sales and deliveries. Counts and the product list are for managers.";
    $("switch").textContent = `Switch to ${PEOPLE[other]}`;
    $("invitetext").textContent = `Open the shop as ${PEOPLE[other]} in a second tab and put the two side by side. Changes appear in the other tab within about 5 seconds.`;
    $("other").textContent = `Open as ${PEOPLE[other]}`;
    $("other").href = `#shop=${shop}&as=${other}`;
    $("recordbox").hidden = !products.length;
    $("addbox").hidden = !manager;

    options($("record").elements.productId, products.map((p) => [p.id, p.name]));
    options($("record").elements.type, [["sold", "Sold"], ["received", "Received"], ...(manager ? [["counted", "Counted"]] : [])]);
    amountLabel();

    const focused = document.activeElement && document.activeElement.dataset.key;
    $("list").replaceChildren(...products.map((p) => row(p, manager)));
    if (focused) focusOn(focused); // the list was rebuilt, so put keyboard focus back

    $("log").replaceChildren(...changes.map((c) => {
      const li = el("li");
      const text = el("span");
      text.append(el("span", c.person, "who"), ` · ${describe(c)}`);
      const time = el("time", new Date(c.at).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }));
      time.dateTime = new Date(c.at).toISOString();
      li.append(text, time);
      return li;
    }));
  }

  function amountLabel() {
    $("amountlabel").textContent = $("record").elements.type.value === "counted" ? "On the shelf" : "How many";
  }

  document.querySelectorAll("[data-role]").forEach((b) => b.addEventListener("click", () => signIn(b.dataset.role)));
  $("switch").addEventListener("click", () => { if (!busy) signIn(data.me.role === "manager" ? "staff" : "manager"); });
  $("record").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = e.target.elements;
    const productId = Number(f.productId.value);
    const type = f.type.value;
    if (await save("POST", "/changes", { productId, type, amount: f.amount.value }, $("message"), nowHave(productId))) f.amount.value = type === "counted" ? "" : "1";
  });
  $("record").elements.type.addEventListener("change", (e) => { amountLabel(); $("record").elements.amount.value = e.target.value === "counted" ? "" : "1"; });
  $("add").addEventListener("submit", async (e) => {
    e.preventDefault();
    const values = Object.fromEntries(new FormData(e.target));
    if (await save("POST", "/products", values, $("addmessage"), () => `${values.name.trim()} added.`)) {
      e.target.reset();
      e.target.elements.namedItem("name").focus();
    }
  });
  $("copy").addEventListener("click", async () => {
    const link = `${location.origin}${location.pathname}#shop=${shop}`;
    try { await navigator.clipboard.writeText(link); say($("copied"), "Link copied. Anyone with it can open this demo shop."); } catch (e) { say($("copied"), `Copy this link: ${link}`); }
  });
  document.addEventListener("visibilitychange", refresh);
  // A shop link pasted into a tab that already has this page open.
  window.addEventListener("hashchange", () => location.reload());
  setInterval(refresh, POLL);

  const wanted = address.get("as");
  session = memory.get();
  if (!window.STOCK_SERVER) showStart();
  else if (shop && PEOPLE[wanted]) { showStart(); signIn(wanted); }
  else if (session) {
    call("GET", "/stock").then((d) => { data = d; render(); }).catch((err) => { showStart(); failed(err, $("startmessage")); });
  } else showStart();
})();
