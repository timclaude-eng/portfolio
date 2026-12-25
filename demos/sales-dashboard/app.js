(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const el = (tag, text, className) => {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (className) node.className = className;
    return node;
  };
  const TOP = 10; // products shown before "Show all"
  let text = Sales.sampleCsv(), fileName = null;
  let data = Sales.read(text);
  let days = 28, showAll = false, bars = [], active = -1;

  const day = (d, year) => new Date(`${Sales.isoDate(d)}T00:00:00Z`).toLocaleDateString(undefined, { day: "numeric", month: "short", year: year ? "numeric" : undefined, timeZone: "UTC" });
  const range = (b) => (b.from === b.to ? day(b.from) : `${day(b.from)} to ${day(b.to)}`);
  function money(n, whole) {
    const digits = whole ? 0 : 2;
    const value = Math.abs(n) < 0.005 ? 0 : n;
    if (data.currency) {
      try { return value.toLocaleString(undefined, { style: "currency", currency: data.currency, minimumFractionDigits: digits, maximumFractionDigits: digits }); } catch (e) { /* not a real currency code */ }
    }
    return `${value < 0 ? "-" : ""}${data.symbol}${Math.abs(value).toLocaleString(undefined, { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
  }
  const percent = (n) => `${Math.round(Math.abs(n) * 100)}%`;
  const count = (n) => n.toLocaleString();

  // A round number at or above n, for the top of the chart.
  function nice(n) {
    if (n <= 0) return 0;
    const power = 10 ** Math.floor(Math.log10(n));
    return [1, 2, 4, 5, 8, 10].map((m) => m * power).find((v) => v >= n * 0.9999);
  }

  function tile(label, value, note) {
    const box = el("div", undefined);
    box.append(el("span", label), el("b", value), el("span", note));
    return box;
  }

  function drawBars(r) {
    bars = r.bars;
    active = -1;
    $("tip").hidden = true;
    const high = nice(bars.reduce((m, b) => Math.max(m, b.sales), 0));
    const low = -nice(-bars.reduce((m, b) => Math.min(m, b.sales), 0));
    const size = high - low || 1;
    const y = (v) => ((high - v) / size) * 100;
    const ticks = [...new Set([high, high / 2, 0, low])];
    const lines = ticks.map((t) => {
      const line = el("div", undefined, t === 0 ? "line zero" : "line");
      line.style.top = `${y(t)}%`;
      line.append(el("span", money(t, t % 1 === 0)));
      return line;
    });
    const cols = el("div", undefined, "cols");
    cols.append(...bars.map((b) => {
      const col = el("div");
      const bar = el("i", undefined, b.sales < 0 ? "down" : "");
      bar.style.top = `${y(Math.max(b.sales, 0))}%`;
      bar.style.height = `${(Math.abs(b.sales) / size) * 100}%`;
      col.append(bar);
      return col;
    }));
    $("plot").replaceChildren(...lines, cols, $("tip"));
    $("dates").replaceChildren(el("span", day(r.from)), el("span", day(r.to)));
    const per = { 1: "day", 7: "week", 28: "4 weeks" }[r.barDays];
    $("charttitle").textContent = `Sales per ${per}`;
    $("plot").setAttribute("aria-label", `Bar chart of sales per ${per}, ${day(r.from, true)} to ${day(r.to, true)}. Use the left and right arrow keys to read each bar.`);
    const firstDays = bars[0].to - bars[0].from + 1;
    $("chartnote").textContent = firstDays < r.barDays ? `The first bar only covers ${firstDays} ${firstDays === 1 ? "day" : "days"}.` : "";
    $("numbers").replaceChildren(...bars.map((b) => { const tr = el("tr"); tr.append(el("td", range(b)), el("td", money(b.sales))); return tr; }));
  }

  function point(i) {
    const cols = $("plot").querySelector(".cols").children;
    if (cols[active]) cols[active].className = "";
    active = i;
    $("tip").hidden = i < 0;
    if (i < 0) return;
    cols[i].className = "on";
    $("tip").textContent = `${range(bars[i])}: ${money(bars[i].sales)}`;
    // Keep the label inside the chart at both ends.
    const width = $("plot").clientWidth, half = $("tip").offsetWidth / 2;
    $("tip").style.left = `${Math.min(Math.max(((i + 0.5) / bars.length) * width, half), Math.max(width - half, half))}px`;
  }

  function drawProducts(r, hasProfit) {
    const rank = $("rank").value;
    const list = [...r.products].sort((a, b) => (b[rank] ?? -Infinity) - (a[rank] ?? -Infinity) || b.sales - a.sales);
    const top = list.reduce((m, p) => Math.max(m, p[rank] || 0), 0);
    $("products").replaceChildren(...(showAll ? list : list.slice(0, TOP)).map((p) => {
      const tr = el("tr");
      const name = el("th", p.name);
      name.scope = "row";
      const meter = el("div", undefined, "meter");
      const fill = el("i");
      fill.style.width = `${top > 0 ? (Math.max(p[rank] || 0, 0) / top) * 100 : 0}%`;
      meter.append(fill);
      name.append(meter);
      const profit = hasProfit ? (p.profit === null ? "No cost" : money(p.profit)) : "No cost";
      tr.append(name, el("td", money(p.sales)), el("td", count(p.units), "wide"), el("td", profit, p.profit < 0 ? "bad" : ""),
        el("td", p.margin === null ? "–" : `${p.margin < 0 ? "-" : ""}${percent(p.margin)}`, "wide"));
      return tr;
    }));
    $("more").hidden = list.length <= TOP;
    $("more").textContent = showAll ? `Show the top ${TOP}` : `Show all ${list.length} products`;
  }

  function render() {
    const { first, last } = Sales.span(data.sales);
    const length = last - first + 1;
    const choices = [[7, "Last 7 days"], [28, "Last 28 days"], [91, "Last 13 weeks"]].filter(([n]) => n < length);
    if (days && !choices.some(([n]) => n === days)) days = 0;
    $("period").replaceChildren(...[...choices, [0, "Everything in the file"]].map(([n, label]) => { const o = el("option", label); o.value = n; return o; }));
    $("period").value = days;

    const r = Sales.report(data.sales, days || undefined);
    const { total, previous } = r;
    const hasProfit = total.costed > 0;
    const rank = $("rank").value;
    $("rank").replaceChildren(...[["sales", "Sales"], ["units", "Units sold"], ...(hasProfit ? [["profit", "Profit"]] : [])].map(([v, label]) => { const o = el("option", label); o.value = v; return o; }));
    $("rank").value = rank && (rank !== "profit" || hasProfit) ? rank : "sales";

    const change = (now, before) => {
      if (!previous) return `${day(r.from, true)} to ${day(r.to, true)}`;
      const g = Sales.growth(now, before);
      if (g === null) return "Nothing to compare with";
      return Math.round(g * 100) === 0 ? `About the same as the ${days} days before` : `${g > 0 ? "▲ Up" : "▼ Down"} ${percent(g)} on the ${days} days before`;
    };
    const g = previous && Sales.growth(total.sales, previous.sales);
    $("headline").textContent = typeof g === "number"
      ? (Math.round(g * 100) === 0 ? "Sales are about the same" : `Sales are ${g > 0 ? "up" : "down"} ${percent(g)}`) : `${money(total.sales, true)} in sales`;
    const best = r.products[0];
    $("lead").textContent = best ? `${typeof g === "number" ? `Compared with the ${days} days before. ` : ""}${best.name} brought in the most, with ${money(best.sales, true)}.` : "Nothing sold in this period.";

    const allCosted = total.costed === total.rows;
    const tiles = [tile("Sales", money(total.sales, true), change(total.sales, previous && previous.sales)), tile("Units sold", count(total.units), change(total.units, previous && previous.units))];
    if (!hasProfit) tiles.push(tile("Profit", "Not known", "Add a cost column to see it"));
    else tiles.push(tile("Profit before other costs", money(total.profit, true), allCosted
      ? (total.sales > 0 ? `${total.profit < 0 ? "-" : ""}${percent(total.profit / total.sales)} of sales` : "") : `Only for the ${money(total.covered, true)} of sales with a cost`));
    $("tiles").replaceChildren(...tiles);

    drawBars(r);
    drawProducts(r, hasProfit);

    $("weekbox").hidden = !r.weekdays;
    if (r.weekdays) {
      const top = r.weekdays.reduce((m, d) => Math.max(m, d.average), 0);
      $("week").replaceChildren(...r.weekdays.flatMap((d) => {
        const meter = el("div", undefined, "meter");
        const fill = el("i");
        fill.style.width = `${top > 0 ? (Math.max(d.average, 0) / top) * 100 : 0}%`;
        meter.append(fill);
        return [el("span", d.name), meter, el("span", money(d.average, true))];
      }));
    }

    const look = [
      ...r.products.filter((p) => p.profit < 0).sort((a, b) => a.profit - b.profit).slice(0, 3).map((p) => `${p.name} lost ${money(-p.profit)}. ${p.units > 0 ? "It sells for less than it costs." : "At least as many were returned as sold."}`),
      ...r.quiet.slice(0, 3).map((p) => `${p.name} hasn't sold for ${p.days} days.`),
    ];
    $("look").replaceChildren(...(look.length ? look : ["Nothing stands out. No product is losing money or has stopped selling."]).map((t) => el("li", t)));

    $("source").textContent = fileName ? `Showing ${fileName}: ${count(data.sales.length)} ${data.sales.length === 1 ? "row" : "rows"}.` : "You're looking at invented sample sales.";
    $("reset").hidden = !fileName;
    $("order").hidden = data.dateOrder !== "unsure";
    $("skipped").hidden = !data.skipped.length;
    $("skipped").firstElementChild.textContent = `${count(data.skipped.length)} ${data.skipped.length === 1 ? "row was" : "rows were"} left out. See why`;
    $("skipped").lastElementChild.replaceChildren(...data.skipped.slice(0, 50).map((s) => el("li", `Line ${s.line}: ${s.reason}`)),
      ...(data.skipped.length > 50 ? [el("li", `And ${count(data.skipped.length - 50)} more.`)] : []));
  }

  // A file that can't be read leaves the current one on screen.
  function open(newText, name, isNew = true) {
    try {
      const next = Sales.read(newText, { monthFirst: $("monthfirst").value === "1" });
      text = newText; fileName = name; data = next; showAll = false;
      if (isNew) days = 28;
      $("message").className = "";
      $("message").textContent = "";
      render();
      return true;
    } catch (err) {
      $("message").className = "error";
      $("message").textContent = `${name || "The sample"} wasn't opened. ${err.message}`;
      return false;
    }
  }

  $("choose").addEventListener("click", () => $("file").click());
  $("file").addEventListener("change", async (e) => {
    const file = e.target.files[0];
    e.target.value = ""; // so the same file can be chosen again after fixing it
    if (!file) return;
    if (/\.(xlsx?|numbers|ods)$/i.test(file.name)) {
      $("message").className = "error";
      $("message").textContent = `${file.name} is a spreadsheet file. Open it, save it as CSV, then choose that file.`;
      return;
    }
    $("monthfirst").value = "";
    open(await file.text(), file.name);
  });
  $("reset").addEventListener("click", () => open(Sales.sampleCsv(), null));
  $("monthfirst").addEventListener("change", () => open(text, fileName, false));
  $("period").addEventListener("change", (e) => { days = Number(e.target.value); render(); });
  $("rank").addEventListener("change", render);
  $("more").addEventListener("click", () => { showAll = !showAll; render(); });
  $("sample").addEventListener("click", () => {
    const url = URL.createObjectURL(new Blob([Sales.sampleCsv()], { type: "text/csv" }));
    const a = el("a");
    a.href = url;
    a.download = "sample-sales.csv";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  $("plot").addEventListener("pointermove", (e) => {
    const box = $("plot").getBoundingClientRect();
    const i = Math.min(bars.length - 1, Math.max(0, Math.floor(((e.clientX - box.left) / box.width) * bars.length)));
    if (i !== active) point(i);
  });
  $("plot").addEventListener("pointerleave", () => point(-1));
  $("plot").addEventListener("blur", () => point(-1));
  $("plot").addEventListener("keydown", (e) => {
    if (e.key === "Escape") return point(-1);
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    const step = e.key === "ArrowRight" ? 1 : -1;
    point(active < 0 ? (step > 0 ? 0 : bars.length - 1) : Math.min(bars.length - 1, Math.max(0, active + step)));
  });
  render();
})();
