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
  const short = (date) => new Date(`${date}T00:00:00Z`).toLocaleDateString(undefined, { day: "numeric", month: "short", timeZone: "UTC" });

  function apply(fn, done) {
    try {
      const saved = store.change(fn);
      $("message").className = "";
      $("message").textContent = saved ? done : "This browser won't save your changes.";
      render();
      return true;
    } catch (err) {
      $("message").className = "error";
      $("message").textContent = err.message;
      return false;
    }
  }

  function shiftBox(s, name, day) {
    const box = el("div", undefined, "shiftbox");
    const remove = el("button", "×");
    remove.type = "button";
    remove.setAttribute("aria-label", `Remove ${name}'s ${s.start} to ${s.end} shift on ${day}`);
    remove.addEventListener("click", () => apply((st) => Rota.removeShift(st, s.id), "Shift removed."));
    box.append(el("span", `${s.start}–${s.end}`), remove);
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
    $("noticetext").textContent = store.isSample ? "You're trying the app with a sample shop." : "Or look around the sample shop first.";
    $("switch").textContent = store.isSample ? "Start my own rota" : "Show the sample";
    $("notice").hidden = !store.isSample && hasStaff;
    $("weekbox").hidden = $("shiftsection").hidden = !hasStaff;
    $("weektitle").textContent = `${short(monday)} to ${short(Rota.addDays(monday, 6))}`;
    $("copy").hidden = shiftCount > 0;
    $("undo").disabled = !store.canUndo;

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
      const b = el("button", `Remove ${t.name}`, "small-button");
      b.type = "button";
      b.addEventListener("click", () => apply((s) => Rota.removeStaff(s, t.id), `${t.name} and all their shifts were removed. Use Undo to bring them back.`));
      return b;
    }));
    $("hours").replaceChildren(...store.state.hours.map((h, i) => {
      const row = el("div");
      const input = (type, label, value) => {
        const x = el("input");
        x.type = type;
        x.setAttribute("aria-label", `${Rota.DAYS[i]} ${label}`);
        if (type === "time") { x.value = value || ""; x.disabled = h.closed; } else x.checked = h.closed;
        x.addEventListener("change", () => {
          const ok = apply((s) => Rota.setHours(s, i, { open: open.value || h.open, close: close.value || h.close, closed: closed.checked }), `${Rota.DAYS[i]}'s hours saved.`);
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
    apply((s) => Rota.addShift(s, { staffId: Number(f.staffId.value), date: f.date.value, start: f.start.value, end: f.end.value }), "Shift added.");
  });
  $("staff").addEventListener("submit", (e) => {
    e.preventDefault();
    const values = Object.fromEntries(new FormData(e.target));
    if (apply((s) => Rota.addStaff(s, values), `${values.name.trim()} added.`)) {
      e.target.reset();
      e.target.elements.namedItem("name").focus();
    }
  });
  const move = (n) => { monday = Rota.addDays(monday, n); $("message").textContent = ""; render(); };
  $("prev").addEventListener("click", () => move(-7));
  $("next").addEventListener("click", () => move(7));
  $("copy").addEventListener("click", () => apply((s) => Rota.copyWeek(s, Rota.addDays(monday, -7), monday), "Last week copied."));
  $("undo").addEventListener("click", () => { store.undo(); $("message").className = ""; $("message").textContent = "Last change undone."; render(); });
  $("switch").addEventListener("click", () => {
    store.useSample(!store.isSample);
    monday = Rota.mondayOf(today);
    $("message").textContent = "";
    render();
    if (!store.isSample) { $("staffbox").open = true; $("staff").elements.namedItem("name").focus(); }
  });
  store.onOtherTab(render);
  if (!store.isSample && !store.state.staff.length) $("staffbox").open = true;
  render();
})();
