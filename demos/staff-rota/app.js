(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const el = (tag, text, className) => {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (className) node.className = className;
    return node;
  };
  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  const store = createStore({
    key: "staff-rota", empty: Rota.empty, sample: () => Rota.sample(today),
    valid: (s) => Array.isArray(s.staff) && Array.isArray(s.shifts) && Array.isArray(s.hours) && s.hours.length === 7,
  });
  let monday = Rota.mondayOf(today);
  let newShift = null; // the shift just saved, so it can be pointed out
  let editing = null; // the shift being changed, or null when adding
  let editingStaff = null; // the person being changed, or null when adding
  function stopEditing() {
    editing = null;
    if (editingStaff) { editingStaff = null; $("staff").reset(); }
  }
  const short = (date) => new Date(`${date}T00:00:00Z`).toLocaleDateString(undefined, { day: "numeric", month: "short", timeZone: "UTC" });

  // Messages show next to the part of the page being used, and only one shows at a time.
  function say(text, box = $("message"), className = "") {
    $("message").textContent = $("setupmessage").textContent = "";
    box.className = className;
    box.textContent = text;
  }

  function apply(fn, done, box) {
    try {
      const saved = store.change(fn);
      stopEditing();
      say(saved ? done : "This browser won't save your changes.", box);
      render();
      return true;
    } catch (err) {
      say(err.message, box, "error");
      return false;
    }
  }

  function shiftBox(s, name, day) {
    const box = el("div", undefined, s.id === newShift || s.id === editing ? "shiftbox new" : "shiftbox");
    const remove = el("button", "×");
    remove.type = "button";
    remove.setAttribute("aria-label", `Remove ${name}'s ${s.start} to ${s.end} shift on ${day}`);
    remove.addEventListener("click", () => apply((st) => Rota.removeShift(st, s.id), "Shift removed."));
    const edit = el("button", `${s.start}–${s.end}`, "time");
    edit.type = "button";
    edit.setAttribute("aria-label", `Change ${name}'s ${s.start} to ${s.end} shift on ${day}`);
    edit.addEventListener("click", () => {
      stopEditing();
      editing = s.id;
      say("");
      render();
      const f = $("shift").elements;
      f.staffId.value = s.staffId;
      f.date.value = s.date;
      f.start.value = s.start;
      f.end.value = s.end;
      $("shiftsection").scrollIntoView({ block: "nearest" });
      f.start.focus({ preventScroll: true });
    });
    box.append(edit, remove);
    return box;
  }

  function render() {
    const { days, totals, shiftCount } = Rota.week(store.state, monday);
    const hasStaff = totals.length > 0;
    const problems = !hasStaff || !shiftCount ? [] : [
      ...days.filter((d) => d.gaps.length).map((d) => `${d.name}: nobody working ${d.gaps.map((g) => g.join(" to ")).join(" and ")}`),
      ...totals.filter((t) => t.over).map((t) => `${t.name}: ${t.hours} hours, and their limit is ${t.maxHours}`),
    ];
    $("headline").textContent = !hasStaff ? "Add your staff to start" : !shiftCount ? "No shifts this week yet"
      : problems.length ? `${problems.length} ${problems.length === 1 ? "thing" : "things"} to fix this week` : "This week is covered";
    $("problems").replaceChildren(...problems.map((p) => el("li", p)));
    $("noticetext").textContent = store.isSample ? "You're trying the app with a sample shop. Changes to it reset when you refresh the page." : "Or look around the sample shop first.";
    $("switch").textContent = store.isSample ? "Start my own rota" : "Show the sample";
    $("notice").hidden = !store.isSample && hasStaff;
    $("weekbox").hidden = $("shiftsection").hidden = !hasStaff;
    $("weektitle").textContent = `${short(monday)} to ${short(Rota.addDays(monday, 6))}`;
    $("copy").hidden = shiftCount > 0;
    $("undo").disabled = !store.canUndo;
    $("shifttitle").textContent = editing ? "Change this shift" : "Add a shift";
    $("shiftsave").textContent = editing ? "Save change" : "Add shift";
    $("cancel").hidden = !editing;
    $("staffsave").textContent = editingStaff ? "Save change" : "Add person";
    $("staffcancel").hidden = !editingStaff;

    $("head").replaceChildren(el("th", "Person"), ...days.map((d) => {
      const th = el("th", d.name);
      th.append(el("span", short(d.date)));
      return th;
    }));
    const rows = totals.map((t) => {
      const tr = el("tr");
      const name = el("th", t.name, t.over ? "over" : "");
      name.scope = "row";
      name.append(el("span", `${t.hours} of ${t.maxHours} hours`));
      tr.append(name, ...days.map((d) => {
        const td = el("td", undefined, d.closed ? "closed" : "");
        td.append(...d.shifts.filter((s) => s.staffId === t.id).map((s) => shiftBox(s, t.name, d.name)));
        return td;
      }));
      return tr;
    });
    const cover = el("tr");
    cover.append(el("th", "Nobody working"), ...days.map((d) => el("td", d.closed ? "Closed" : d.gaps.map((g) => g.join("–")).join(", ") || "Covered", d.closed ? "closed" : d.gaps.length ? "nobody" : "")));
    $("body").replaceChildren(...rows, cover);

    const pick = (select, options) => {
      const chosen = select.value;
      select.replaceChildren(...options.map(([value, label]) => { const o = el("option", label); o.value = value; return o; }));
      if (options.some(([v]) => String(v) === chosen)) select.value = chosen;
    };
    pick($("shift").elements.staffId, totals.map((t) => [t.id, t.name]));
    pick($("shift").elements.date, days.map((d) => [d.date, `${d.name} ${short(d.date)}`]));

    $("people").replaceChildren(...totals.map((t) => {
      const li = el("li");
      const edit = el("button", "Edit", "small-button");
      edit.type = "button";
      edit.dataset.staff = t.id;
      edit.setAttribute("aria-label", `Edit ${t.name}`);
      edit.addEventListener("click", () => {
        stopEditing();
        editingStaff = t.id;
        say("");
        render();
        const f = $("staff").elements;
        f.namedItem("maxHours").value = t.maxHours;
        f.namedItem("name").value = t.name;
        f.namedItem("name").focus();
      });
      const b = el("button", "Remove", "small-button quiet");
      b.type = "button";
      b.setAttribute("aria-label", `Remove ${t.name}`);
      b.addEventListener("click", () => apply((s) => Rota.removeStaff(s, t.id), `${t.name} and all their shifts were removed. Use Undo to bring them back.`, $("setupmessage")));
      const buttons = el("div", undefined, "buttons");
      buttons.append(edit, b);
      li.append(el("span", `${t.name}, up to ${t.maxHours} hours a week`), buttons);
      return li;
    }));
    $("hours").replaceChildren(...store.state.hours.map((h, i) => {
      const row = el("div");
      const input = (type, label, value) => {
        const x = el("input");
        x.type = type;
        x.setAttribute("aria-label", `${Rota.DAYS[i]} ${label}`);
        if (type === "time") { x.value = value || ""; x.disabled = h.closed; } else x.checked = h.closed;
        x.addEventListener("change", () => {
          const ok = apply((s) => Rota.setHours(s, i, { open: open.value || h.open, close: close.value || h.close, closed: closed.checked }), `${Rota.DAYS[i]}'s hours saved.`, $("setupmessage"));
          if (!ok) render(); // put the last good time back
        });
        return x;
      };
      const open = input("time", "opening time", h.open);
      const close = input("time", "closing time", h.close);
      const closed = input("checkbox", "closed");
      const label = el("label");
      label.append(closed, " Closed");
      row.append(el("strong", Rota.DAYS[i]), open, close, label);
      return row;
    }));
  }

  $("shift").addEventListener("submit", (e) => {
    e.preventDefault();
    const f = e.target.elements;
    const shift = { staffId: Number(f.staffId.value), date: f.date.value, start: f.start.value, end: f.end.value };
    const id = editing;
    newShift = id || store.state.nextId;
    const text = (select) => select.selectedOptions[0].textContent;
    const added = apply((s) => (id ? Rota.updateShift(s, id, shift) : Rota.addShift(s, shift)), `${id ? "Changed" : "Added"}: ${text(f.staffId)}, ${text(f.date)}, ${shift.start} to ${shift.end}.`);
    if (added) document.querySelector(".shiftbox.new").scrollIntoView({ block: "nearest", inline: "center" });
    newShift = null;
  });
  $("staff").addEventListener("submit", (e) => {
    e.preventDefault();
    const values = Object.fromEntries(new FormData(e.target));
    const id = editingStaff;
    if (!apply((s) => (id ? Rota.updateStaff(s, id, values) : Rota.addStaff(s, values)), `${values.name.trim()} ${id ? "saved" : "added"}.`, $("setupmessage"))) return;
    e.target.reset();
    (id ? document.querySelector(`[data-staff="${id}"]`) : e.target.elements.namedItem("name")).focus();
  });
  $("cancel").addEventListener("click", () => { stopEditing(); say(""); render(); });
  $("staffcancel").addEventListener("click", () => { stopEditing(); say(""); render(); });
  const move = (n) => { stopEditing(); monday = Rota.addDays(monday, n); say(""); render(); };
  $("prev").addEventListener("click", () => move(-7));
  $("next").addEventListener("click", () => move(7));
  $("copy").addEventListener("click", () => apply((s) => Rota.copyWeek(s, Rota.addDays(monday, -7), monday), "Last week copied."));
  $("undo").addEventListener("click", () => { stopEditing(); store.undo(); say("Last change undone."); render(); });
  $("switch").addEventListener("click", () => {
    stopEditing();
    store.useSample(!store.isSample);
    monday = Rota.mondayOf(today);
    say("");
    render();
    if (!store.isSample) { $("staffbox").open = true; $("staff").elements.namedItem("name").focus(); }
  });
  store.onOtherTab(() => { stopEditing(); render(); });
  if (!store.isSample && !store.state.staff.length) $("staffbox").open = true;
  render();
})();
