(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const el = (tag, text, className) => {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (className) node.className = className;
    return node;
  };
  const store = createStore({ key: "customer-service", empty: Enquiries.empty, sample: () => Enquiries.sample(), valid: (s) => Array.isArray(s.items) && Number.isInteger(s.nextId) });
  const open = new Set(); // enquiries whose history is showing
  let filter = "open";
  const FILTERS = { open: "Open", reply: Enquiries.STATUS.reply, waiting: Enquiries.STATUS.waiting, done: Enquiries.STATUS.done };
  const shows = (f, i) => (f === "open" ? i.status !== "done" : i.status === f);

  function apply(fn, box, done) {
    try {
      const saved = store.change(fn);
      box.className = "";
      box.textContent = saved ? done : "This browser won't save your changes.";
      render();
      return true;
    } catch (err) {
      box.className = "error";
      box.textContent = err.message;
      return false;
    }
  }

  function button(label, i, fn) {
    const b = el("button", label, "small-button");
    b.type = "button";
    b.setAttribute("aria-label", `${label}: ${i.customer}`);
    b.addEventListener("click", fn);
    return b;
  }

  function card(i, now) {
    const li = el("li", undefined, i.late ? "late" : i.status);
    const wait = { reply: `Waiting ${Enquiries.ago(now - i.since)} for a reply`, waiting: `We replied ${Enquiries.ago(now - i.since)} ago`, done: `Done ${Enquiries.ago(now - i.since)} ago` }[i.status];
    const top = el("div", undefined, "row");
    top.append(el("strong", i.customer), el("span", wait, "wait"));
    const actions = el("div", undefined, "buttons");
    const set = (status, message) => () => apply((s) => Enquiries.setStatus(s, i.id, status), $("message"), `${i.customer}: ${message}`);
    if (i.status === "reply") actions.append(button("We replied", i, set("waiting", "now waiting for the customer.")));
    if (i.status === "waiting") actions.append(button("They wrote back", i, set("reply", "needs a reply.")));
    actions.append(i.status === "done" ? button("Reopen", i, set("reply", "reopened.")) : button("Mark done", i, set("done", "marked done.")));

    const history = el("details");
    history.open = open.has(i.id);
    history.addEventListener("toggle", () => (history.open ? open.add(i.id) : open.delete(i.id)));
    const log = el("ol", undefined, "log");
    log.append(...i.log.map((l) => {
      const row = el("li");
      const time = el("time", new Date(l.at).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }));
      time.dateTime = new Date(l.at).toISOString();
      row.append(el("span", l.text), time);
      return row;
    }));
    const form = el("form", undefined, "note");
    const input = el("input");
    input.maxLength = 500;
    input.setAttribute("aria-label", `Note for ${i.customer}`);
    form.append(input, el("button", "Add note", "small-button"));
    form.addEventListener("submit", (e) => { e.preventDefault(); apply((s) => Enquiries.addNote(s, i.id, input.value), $("message"), `Note added for ${i.customer}.`); });
    history.append(el("summary", `History and notes (${i.log.length})`), log, form);
    li.append(top, el("p", i.details), el("div", `${i.topic}${i.owner ? `, handled by ${i.owner}` : ", nobody assigned"}`, "meta"), el("div", undefined, "gap"), actions, history);
    li.querySelector(".gap").style.height = "12px";
    return li;
  }

  function render() {
    const now = Date.now();
    const items = Enquiries.list(store.state, now);
    const late = items.filter((i) => i.late).length;
    const reply = items.filter((i) => i.status === "reply").length;
    $("headline").textContent = !items.length ? "Add your first enquiry" : late ? `${late} ${late === 1 ? "customer has" : "customers have"} waited over a day`
      : reply ? `${reply} ${reply === 1 ? "customer needs" : "customers need"} a reply` : "Everyone has a reply";
    $("lead").textContent = late && reply > late ? `${reply} need a reply in total. The longest wait is at the top.` : "";
    $("noticetext").textContent = store.isSample ? "You're trying the app with sample customers. Changes to them reset when you refresh the page." : "Or look around with sample customers first.";
    $("switch").textContent = store.isSample ? "Start with an empty list" : "Show the sample";
    $("notice").hidden = !store.isSample && items.length > 0;
    $("listbox").hidden = !items.length && !store.canUndo;
    $("undo").disabled = !store.canUndo;
    $("filters").replaceChildren(...Object.entries(FILTERS).map(([key, label]) => {
      const b = el("button", `${label} (${items.filter((i) => shows(key, i)).length})`, "small-button");
      b.type = "button";
      b.setAttribute("aria-pressed", String(filter === key));
      b.addEventListener("click", () => { filter = key; render(); });
      return b;
    }));
    const visible = items.filter((i) => shows(filter, i));
    $("cases").replaceChildren(...(visible.length ? visible.map((i) => card(i, now)) : [el("li", "Nothing here.")]));
  }

  $("add").elements.topic.append(...Enquiries.TOPICS.map((t) => el("option", t)));
  $("add").addEventListener("submit", (e) => {
    e.preventDefault();
    const values = Object.fromEntries(new FormData(e.target));
    if (apply((s) => Enquiries.add(s, values), $("addmessage"), `${values.customer.trim()} added.`)) e.target.reset();
  });
  $("undo").addEventListener("click", () => { store.undo(); $("message").className = ""; $("message").textContent = "Last change undone."; render(); });
  $("switch").addEventListener("click", () => {
    store.useSample(!store.isSample);
    open.clear();
    filter = "open";
    $("message").textContent = $("addmessage").textContent = "";
    render();
    if (!store.isSample) $("add").elements.customer.focus();
  });
  store.onOtherTab(render);
  render();
  // Keep waiting times current, but not while someone is writing a note.
  setInterval(() => { if (!document.activeElement || !document.activeElement.closest(".cases")) render(); }, 60000);
})();
