// משיט 30 self-test – one script for all pages. window.PAGE = {kind, ep?}; window.BANK, window.EPS from bank.js
(function () {
  const B = window.BANK, EPS = window.EPS, P = window.PAGE;
  // progress is kept per page: {pageId: {questionNumber: chosenLetter}}, so each part is independent
  const KEY = "m30-progress-v2";
  localStorage.removeItem("m30-progress-v1");
  const load = () => { try { const v = JSON.parse(localStorage.getItem(KEY)); return v && typeof v === "object" ? v : {}; } catch (e) { return {}; } };
  let all = load();
  const save = () => localStorage.setItem(KEY, JSON.stringify(all));
  const pid = (kind, ep) => (kind === "ep" ? "ep" + String(ep).padStart(2, "0") : kind);
  // ---- database sync (Neon; write-only role). The connection string is set once per device by opening
  // the private link …/quiz/#db=<url>; it is kept only in this browser. Answers wait in an outbox until sent.
  const REV = window.REV || "", OUTBOX = "m30-outbox", DBKEY = "m30-db";
  const takeLink = () => {
    if (!location.hash.startsWith("#db=")) return false;
    localStorage.setItem(DBKEY, decodeURIComponent(location.hash.slice(4)));
    history.replaceState(null, "", location.pathname + location.search);
    return true;
  };
  takeLink();
  addEventListener("hashchange", () => { if (takeLink()) location.reload(); });
  const dbUrl = () => localStorage.getItem(DBKEY);
  const outbox = () => { try { return JSON.parse(localStorage.getItem(OUTBOX)) || []; } catch (e) { return []; } };
  const setOutbox = (o) => localStorage.setItem(OUTBOX, JSON.stringify(o));
  const UA = navigator.userAgent;
  const device = (/Android/.test(UA) ? "android" : /iPhone|iPad/.test(UA) ? "ios" : /Mac/.test(UA) ? "mac" : /Windows/.test(UA) ? "windows" : /Linux/.test(UA) ? "linux" : "other")
    + " " + ((/(Edg|Firefox|Chrome|Safari)\//.exec(UA) || ["", ""])[1]).toLowerCase();
  const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now() + "-" + Math.random().toString(36).slice(2));
  const now = () => new Date().toISOString();
  function enqueue(item) { setOutbox([...outbox(), { id: uid(), rev: REV, device, ...item }]); flush(); }
  const COLS = {
    answer: ["answers", ["client_id", "n", "rev", "page", "chosen", "correct", "answered_at", "ms_to_answer", "source", "device"],
      (i) => [i.id, i.n, i.rev, i.page, i.chosen, i.correct, i.at, i.ms, i.source, i.device]],
    event: ["events", ["client_id", "kind", "page", "n", "rev", "at", "device"],
      (i) => [i.id, i.kind, i.page, i.n ?? null, i.rev, i.at, i.device]],
  };
  let flushing = false, syncErr = "";
  async function send(items) {
    const url = dbUrl(), host = new URL(url.replace(/^postgres(ql)?:/, "https:")).hostname;
    for (const type of Object.keys(COLS)) {
      const its = items.filter((i) => i.type === type); if (!its.length) continue;
      const [table, cols, vals] = COLS[type], params = [];
      const rows = its.map((i) => "(" + vals(i).map((v) => { params.push(v); return "$" + params.length; }).join(",") + ")");
      const r = await fetch(`https://${host}/sql`, { method: "POST",
        headers: { "Neon-Connection-String": url },  // no Content-Type: Neon CORS does not allow it
        body: JSON.stringify({ query: `INSERT INTO ${table} (${cols.join(",")}) VALUES ${rows.join(",")} ON CONFLICT DO NOTHING`, params }) });
      if (!r.ok) { const e = new Error((await r.json().catch(() => ({}))).message || "HTTP " + r.status); e.status = r.status; throw e; }
    }
  }
  async function flush() {
    syncUI();
    if (!dbUrl() || flushing) return;
    const items = outbox().slice(0, 100); if (!items.length) return;
    flushing = true; let done = new Set();
    try { await send(items); done = new Set(items.map((i) => i.id)); syncErr = ""; }
    catch (e) {
      syncErr = String(e.message || e);
      if (e.status === 400) {  // the server rejected the batch: send one by one and drop only items it rejects
        for (const i of items) {
          try { await send([i]); done.add(i.id); }
          catch (e2) { if (e2.status === 400) { done.add(i.id); localStorage.setItem("m30-rejected", JSON.stringify([...JSON.parse(localStorage.getItem("m30-rejected") || "[]"), { i, err: String(e2.message) }].slice(-50))); } }
        }
        if (done.size === items.length) syncErr = "";
      }
    }
    setOutbox(outbox().filter((i) => !done.has(i.id)));
    flushing = false; syncUI();
    if (done.size && outbox().length) flush();
  }
  function syncUI() {
    const el = document.getElementById("sync"); if (!el) return;
    const n = outbox().length;
    el.className = "sync " + (!dbUrl() ? "off" : n ? "pend" : "ok");
    el.textContent = !dbUrl() ? "⚪ לא מחובר למסד הנתונים – התשובות נשמרות רק בדפדפן הזה"
      : !n ? "🟢 כל התשובות נשמרו במסד הנתונים"
      : `🟡 ממתינות לשמירה: ${n}` + (syncErr ? ` (${syncErr.slice(0, 60)})` : "");
  }
  addEventListener("online", flush);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) flush(); });
  setInterval(flush, 30000);

  const ans = (p, b) => (!p[b.n] ? "" : p[b.n] === b.a ? "r" : "w");
  const $ = (s, r = document) => r.querySelector(s);
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const app = $("#app");
  const epName = (n) => (EPS[n - 1] ? EPS[n - 1].title : "");
  const shortEp = (n) => (EPS[n - 1] ? `שיעור ${EPS[n - 1].lesson} חלק ${EPS[n - 1].part}` : "");
  const covered = (b) => b.c === "full" || b.c === "combined";
  const pad = (n) => String(n).padStart(2, "0");

  function setFor(kind, ep) {
    if (kind === "ep") return B.filter((b) => covered(b) && b.ep <= ep);
    if (kind === "partial") return B.filter((b) => b.c === "partial");
    if (kind === "none") return B.filter((b) => b.c === "none");
    return B.slice();
  }
  function stats(list, p) {
    let r = 0, w = 0;
    list.forEach((b) => { const s = ans(p, b); if (s === "r") r++; else if (s === "w") w++; });
    return { r, w, total: list.length };
  }
  function bar(s) {
    const pr = s.total ? (100 * s.r) / s.total : 0, pw = s.total ? (100 * s.w) / s.total : 0;
    return `<div class="pbar" title="נכון ${s.r} · שגוי ${s.w} · מתוך ${s.total}"><i class="r" style="width:${pr}%"></i><i class="w" style="width:${pw}%"></i></div>`;
  }

  // ---------------- index ----------------
  if (dbUrl() && !localStorage.getItem("m30-imported")) {
    const byN = Object.fromEntries(B.map((b) => [b.n, b])), items = [];
    for (const [page, p] of Object.entries(all)) for (const [n, chosen] of Object.entries(p))
      if (byN[n]) items.push({ id: uid(), rev: REV, device, type: "answer", n: +n, page, chosen, correct: chosen === byN[n].a, at: null, ms: null, source: "import" });
    setOutbox([...outbox(), ...items]); localStorage.setItem("m30-imported", now());
  }
  function row(href, id, t, list, meta) {
    const s = stats(list, all[id] || {}), done = s.r + s.w;
    return `<div class="row"><a class="rl" href="${href}"><div class="t">${t}</div>
      <div class="m">${meta}${done ? ` · ענית ${done}: <span class="ok">✓ ${s.r}</span> <span class="bad">✗ ${s.w}</span>` : ""}</div></a>
      <div class="ra">${bar(s)}<button class="clr" data-id="${id}" ${done ? "" : "disabled"} title="איפוס ההתקדמות בחלק הזה">איפוס</button></div></div>`;
  }
  if (P.kind === "index") {
    let rows = "", lastLesson = 0;
    EPS.forEach((e) => {
      if (e.lesson !== lastLesson) { rows += `<h2>שיעור ${e.lesson}</h2>`; lastLesson = e.lesson; }
      const list = setFor("ep", e.ep), nw = list.filter((b) => b.ep === e.ep).length;
      rows += row(`ep${pad(e.ep)}.html`, pid("ep", e.ep), esc(e.title), list,
        `${list.length} שאלות עד כאן · ${nw ? "+" + nw + " חדשות בפרק" : "אין שאלות חדשות בפרק"}`);
    });
    const sec = (href, t, kind, d) => { const l = setFor(kind); return row(href, kind, t, l, `${l.length} שאלות · ${d}`); };
    app.innerHTML = `<header><h1>משיט 30 – תרגול לפי פרקי הפודקאסט</h1>
      <p>לכל פרק בפודקאסט יש עמוד עם כל שאלות המאגר הרשמי (רשות הספנות והנמלים) שאפשר לפתור אחרי שמיעת הפודקאסט עד הפרק הזה, כולל הסבר איך מגיעים לתשובה. ההתקדמות נשמרת בדפדפן הזה.</p>
      <p class="links"><a href="../">לפודקאסט</a> · <a href="../mashit30.xml">RSS</a></p><p id="sync"></p></header>
      ${rows}<h2>לשינון</h2>
      ${sec("partial.html", "כיסוי חלקי", "partial", "הפודקאסט מכסה רק חלק ממה שצריך")}
      ${sec("none.html", "לא מכוסה בפודקאסט", "none", "לא נלמד בקורס – הסבר מידע כללי או לשינון")}
      ${sec("all.html", "כל המאגר", "all", "כל 362 השאלות לפי הסדר")}
      <p class="foot"><button id="resetAll">איפוס ההתקדמות בכל החלקים</button></p>`;
    $("#resetAll").onclick = () => { if (confirm("לאפס את ההתקדמות בכל החלקים?")) { all = {}; save(); enqueue({ type: "event", kind: "reset-all", page: "", at: now() }); location.reload(); } };
    app.querySelectorAll(".clr").forEach((c) => (c.onclick = () => {
      if (confirm("לאפס את ההתקדמות בחלק הזה?")) { delete all[c.dataset.id]; save(); enqueue({ type: "event", kind: "reset", page: c.dataset.id, at: now() }); location.reload(); } }));
    flush();
    return;
  }

  // ---------------- quiz page ----------------
  const base = setFor(P.kind, P.ep);
  const ID = pid(P.kind, P.ep);
  const prog = () => all[ID] || (all[ID] = {});
  const opt = { scope: P.kind === "ep" ? "all" : "all", filter: "all", shuffle: false };
  let list = [], idx = 0;
  const title = P.kind === "ep" ? epName(P.ep) : P.kind === "partial" ? "כיסוי חלקי – לשינון" : P.kind === "none" ? "לא מכוסה בפודקאסט – לשינון" : "כל המאגר";
  const sub = P.kind === "ep" ? "כל השאלות שאפשר לפתור אחרי הפודקאסט עד הפרק הזה (כולל פרקים קודמים)"
    : P.kind === "partial" ? "הפודקאסט מכסה רק חלק ממה שצריך כדי לענות – כאן כדאי לשנן. מסודר לפי הפרק שבו הנושא מופיע."
    : P.kind === "none" ? "שאלות שהקורס לא מכסה. ההסבר מבוסס על ידע כללי בימאות, או מסומן לשינון."
    : "כל 362 שאלות המאגר לפי מספר השאלה.";

  function rebuild(keepN) {
    let l = base.slice();
    if (P.kind === "ep" && opt.scope === "new") l = l.filter((b) => b.ep === P.ep);
    if (opt.filter === "todo") l = l.filter((b) => !ans(prog(), b));
    if (opt.filter === "wrong") l = l.filter((b) => ans(prog(), b) === "w");
    if (opt.shuffle) { for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [l[i], l[j]] = [l[j], l[i]]; } }
    else if (P.kind === "all") l.sort((a, b) => a.n - b.n);
    else l.sort((a, b) => (a.ep || 99) - (b.ep || 99) || a.n - b.n);
    list = l;
    idx = keepN ? Math.max(0, list.findIndex((b) => b.n === keepN)) : 0;
    render();
  }

  function shell() {
    const prev = P.kind === "ep" && P.ep > 1 ? `<a href="ep${pad(P.ep - 1)}.html">→ פרק קודם</a>` : "";
    const next = P.kind === "ep" && P.ep < 25 ? `<a href="ep${pad(P.ep + 1)}.html">פרק הבא ←</a>` : "";
    app.innerHTML = `<header><p class="links"><a href="index.html">כל הפרקים</a>${prev ? " · " + prev : ""}${next ? " · " + next : ""}</p>
      <h1>${esc(title)}</h1><p>${sub}</p><p id="sync"></p></header>
      <div class="controls">
        ${P.kind === "ep" ? `<label>היקף <select id="scope"><option value="all">כל השאלות עד כאן</option><option value="new">רק החדשות בפרק הזה</option></select></label>` : ""}
        <label>הצג <select id="filter"><option value="all">הכל</option><option value="todo">שלא עניתי</option><option value="wrong">טעויות</option></select></label>
        <label class="chk"><input type="checkbox" id="shuffle"> ערבוב</label>
        <button id="resetPage">איפוס החלק הזה</button>
      </div>
      <div id="stat"></div><div id="card"></div><div id="grid"></div>`;
    if ($("#scope")) $("#scope").onchange = (e) => { opt.scope = e.target.value; rebuild(); };
    $("#filter").onchange = (e) => { opt.filter = e.target.value; rebuild(); };
    $("#shuffle").onchange = (e) => { opt.shuffle = e.target.checked; rebuild(); };
    $("#resetPage").onclick = () => { if (confirm("לאפס את ההתקדמות בחלק הזה?")) { delete all[ID]; save(); enqueue({ type: "event", kind: "reset", page: ID, at: now() }); rebuild(); } };
  }

  function stat() {
    const s = stats(P.kind === "ep" && opt.scope === "new" ? base.filter((b) => b.ep === P.ep) : base, prog());
    $("#stat").innerHTML = `<div class="stat"><span>✓ ${s.r} · ✗ ${s.w} · נותרו ${s.total - s.r - s.w} מתוך ${s.total}</span>${bar(s)}</div>`;
  }
  let shownAt = Date.now();
  function render() {
    shownAt = Date.now();
    stat();
    $("#grid").innerHTML = list.map((b, i) => `<button class="g ${ans(prog(), b)} ${i === idx ? "cur" : ""}" data-i="${i}" title="שאלה ${b.n}">${b.n}</button>`).join("");
    $("#grid").querySelectorAll(".g").forEach((g) => (g.onclick = () => { idx = +g.dataset.i; render(); window.scrollTo({ top: $("#card").offsetTop - 10, behavior: "smooth" }); }));
    const card = $("#card");
    if (!list.length) { card.innerHTML = `<div class="card empty">${opt.filter === "wrong" ? "אין טעויות 🎉" : opt.filter === "todo" ? "ענית על הכל 🎉" : "אין שאלות"}</div>`; return; }
    const b = list[idx];
    const tag = P.kind === "ep" ? (b.ep === P.ep ? "חדשה בפרק הזה" : `נלמד ב${shortEp(b.ep)}`)
      : P.kind === "partial" ? `כיסוי חלקי ב${shortEp(b.ep)}` : P.kind === "none" ? "לא מכוסה בקורס"
      : b.ep ? `${b.c === "partial" ? "כיסוי חלקי" : "נלמד"} ב${shortEp(b.ep)}` : "לא מכוסה בקורס";
    card.innerHTML = `<div class="card">
      <div class="meta"><span>שאלה ${b.n} במאגר · ${tag}</span><span>${idx + 1} / ${list.length}</span></div>
      <details class="exam" ${localStorage.getItem("m30-exam") === "closed" ? "" : "open"}><summary>איך השאלה נראית במבחן (מתוך קובץ המאגר הרשמי)</summary>
        <div class="scroll"><a href="pdf/q${String(b.n).padStart(3, "0")}.png" target="_blank"><img src="pdf/q${String(b.n).padStart(3, "0")}.png" alt="שאלה ${b.n} במאגר הרשמי"></a></div></details>
      <p class="q">${esc(b.q)}</p>
      ${b.i.length ? `<div class="imgs">${b.i.map(([f, c]) => `<a href="img/${f}" target="_blank"><figure><img src="img/${f}" alt="${esc(c)}" loading="lazy"><figcaption>${esc(c)}</figcaption></figure></a>`).join("")}</div>` : ""}
      <div class="opts">${b.o.map(([l, t]) => `<button class="opt" data-l="${l}"><b>${l}.</b><span>${esc(t)}</span></button>`).join("")}</div>
      <div class="fb" hidden></div>
      <div class="nav"><button id="prev" ${idx === 0 ? "disabled" : ""}>→ הקודמת</button><button id="next" class="primary" ${idx >= list.length - 1 ? "disabled" : ""}>הבאה ←</button></div>
    </div>`;
    card.querySelector("details.exam").ontoggle = (e) => localStorage.setItem("m30-exam", e.target.open ? "open" : "closed");
    const fb = card.querySelector(".fb");
    const reveal = (chosen) => {
      card.querySelectorAll(".opt").forEach((o) => { o.disabled = true; if (o.dataset.l === b.a) o.classList.add("right"); });
      if (chosen && chosen !== b.a) card.querySelector(`.opt[data-l="${chosen}"]`).classList.add("wrong");
      const ok = chosen === b.a;
      fb.hidden = false;
      fb.innerHTML = `${chosen ? `<div class="verdict ${ok ? "ok" : "bad"}">${ok ? "✓ נכון!" : "✗ לא נכון – התשובה הנכונה: " + b.a}</div>` : ""}
        ${b.w ? `<div class="warn">⚠ שים לב: ${esc(b.w)}</div>` : ""}
        <div class="expl"><b>איך מגיעים לתשובה:</b> ${esc(b.x)}</div>
        ${b.s.length ? `<div class="src">מקור: ${b.s.map(esc).join(" · ")}</div>` : ""}
        <button class="again">ענה שוב על השאלה</button>`;
      fb.querySelector(".again").onclick = () => { delete prog()[b.n]; save(); enqueue({ type: "event", kind: "again", page: ID, n: b.n, at: now() }); render(); };
    };
    card.querySelectorAll(".opt").forEach((o) => (o.onclick = () => {
      prog()[b.n] = o.dataset.l; save();
      enqueue({ type: "answer", n: b.n, page: ID, chosen: o.dataset.l, correct: o.dataset.l === b.a, at: now(), ms: Date.now() - shownAt, source: "live" });
      reveal(o.dataset.l);
      stat();
      const g = $(`#grid .g[data-i="${idx}"]`); if (g) { g.classList.remove("r", "w"); g.classList.add(ans(prog(), b)); }
    }));
    if (prog()[b.n]) reveal(prog()[b.n]);  // already answered on this page: show what was chosen
    $("#prev").onclick = () => { idx--; render(); };
    $("#next").onclick = () => { idx++; render(); };
  }

  shell();
  rebuild();
  flush();
  document.addEventListener("keydown", (e) => {
    if (e.target.tagName === "SELECT" || e.target.tagName === "INPUT") return;
    if (e.key === "ArrowLeft" && idx < list.length - 1) { idx++; render(); }
    if (e.key === "ArrowRight" && idx > 0) { idx--; render(); }
    const m = { 1: "א", 2: "ב", 3: "ג", 4: "ד" }[e.key];
    if (m) { const o = document.querySelector(`.opt[data-l="${m}"]:not([disabled])`); if (o) o.click(); }
  });
})();
