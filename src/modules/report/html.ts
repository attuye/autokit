import type { Finding } from "../analyze/patterns.js";
import type { TestStats } from "../flaky/analyze.js";
import type { TestRecord } from "../flaky/reporter.js";
import { formatMs, type SlowTest } from "../flaky/slow.js";
import { AREAS, AREA_LABEL, type Area, type FailureGroupView, type FullReport, type ReportData, type RunSummary } from "./data.js";

const ESCAPES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => ESCAPES[c]);
const pct = (n: number) => `${Math.round(n * 100)}%`;
const when = (iso: string) => new Date(iso).toLocaleString();

const STATUS: Record<TestRecord["outcome"], { label: string; cls: string }> = {
  unexpected: { label: "Failed", cls: "fail" },
  flaky: { label: "Flaky", cls: "flaky" },
  expected: { label: "Passed", cls: "pass" },
  skipped: { label: "Skipped", cls: "skip" },
};

// ---------- styles ----------

const DARK = `--bg:#0b1220;--card:#111a2e;--ink:#e2e8f0;--muted:#94a3b8;--line:#1f2a44;--code:#0d1526;--hover:#16213a;--shadow:none;`;

const CSS = `
:root{--bg:#f5f7fa;--card:#fff;--ink:#0f172a;--muted:#64748b;--line:#e3e8ef;--code:#f1f5f9;--hover:#f8fafc;
--pass:#16a34a;--fail:#dc2626;--flaky:#d97706;--skip:#94a3b8;--info:#2563eb;--accent:#0b6e4f;
--shadow:0 1px 2px rgba(15,23,42,.05),0 2px 8px rgba(15,23,42,.06);--radius:14px}
[data-theme=dark]{${DARK}}
@media (prefers-color-scheme:dark){:root:not([data-theme=light]){${DARK}}}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--ink);font:14px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif}
.wrap{max-width:1180px;margin:0 auto;padding:32px 24px 48px}
h1{font-size:26px;margin:2px 0 4px;letter-spacing:-.01em}
h2{font-size:16px;margin:0 0 14px;display:flex;align-items:center;gap:8px}
.eyebrow{text-transform:uppercase;letter-spacing:.08em;font-size:11px;font-weight:700;color:var(--accent)}
.muted{color:var(--muted)}
.top{display:flex;justify-content:space-between;align-items:flex-start;gap:16px;margin-bottom:24px}
.top-right{display:flex;gap:10px;align-items:center}
.badge{padding:6px 12px;border-radius:999px;font-weight:600;font-size:13px;white-space:nowrap}
.badge.pass{background:color-mix(in srgb,var(--pass) 14%,transparent);color:var(--pass)}
.badge.fail{background:color-mix(in srgb,var(--fail) 14%,transparent);color:var(--fail)}
.badge.flaky{background:color-mix(in srgb,var(--flaky) 16%,transparent);color:var(--flaky)}
.icon-btn{border:1px solid var(--line);background:var(--card);color:var(--ink);border-radius:10px;width:36px;height:36px;cursor:pointer;font-size:16px}
.card{background:var(--card);border:1px solid var(--line);border-radius:var(--radius);box-shadow:var(--shadow);padding:20px;margin-bottom:20px}
.kpis{display:grid;grid-template-columns:200px repeat(auto-fit,minmax(120px,1fr));gap:14px;margin-bottom:20px}
.kpi{background:var(--card);border:1px solid var(--line);border-radius:var(--radius);box-shadow:var(--shadow);padding:16px 18px}
.kpi .v{font-size:26px;font-weight:700;letter-spacing:-.02em}
.kpi .l{color:var(--muted);font-size:12px;font-weight:600;text-transform:uppercase;letter-spacing:.05em}
.kpi.ring{display:flex;align-items:center;gap:14px}
.v.pass{color:var(--pass)}.v.fail{color:var(--fail)}.v.flaky{color:var(--flaky)}.v.skip{color:var(--skip)}
.donut{width:84px;height:84px}
.d-track{fill:none;stroke:var(--line);stroke-width:9}
.d-value{fill:none;stroke-width:9;stroke-linecap:round}
.d-value.good{stroke:var(--pass)}.d-value.warn{stroke:var(--flaky)}.d-value.bad{stroke:var(--fail)}
.donut text{fill:var(--ink);font-weight:700;font-size:17px}
.history{width:100%;height:96px;display:block}
.s-pass{fill:var(--pass)}.s-fail{fill:var(--fail)}.s-flaky{fill:var(--flaky)}.s-skip{fill:var(--skip)}
.legend{display:flex;gap:16px;margin-top:10px;font-size:12px;color:var(--muted)}
.legend i{display:inline-block;width:10px;height:10px;border-radius:3px;margin-right:6px;vertical-align:-1px}
.grid2{display:grid;grid-template-columns:1fr 1fr;gap:20px}
@media (max-width:860px){.grid2{grid-template-columns:1fr}.kpis{grid-template-columns:1fr 1fr}}
.finding{border:1px solid var(--line);border-left:4px solid var(--info);border-radius:10px;padding:12px 14px;margin-bottom:10px}
.finding.high{border-left-color:var(--fail)}.finding.medium{border-left-color:var(--flaky)}
.finding .t{font-weight:700;margin-bottom:2px}
.finding .a{margin-top:6px;color:var(--accent);font-weight:600}
.group{border:1px solid var(--line);border-radius:10px;padding:12px 14px;margin-bottom:10px}
.group-head{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-bottom:6px}
.tag{font-size:12px;font-weight:600;padding:2px 8px;border-radius:999px;background:var(--code);color:var(--muted)}
.tag.fail{background:color-mix(in srgb,var(--fail) 12%,transparent);color:var(--fail)}
pre,code{font-family:ui-monospace,SFMono-Regular,Consolas,"Liberation Mono",monospace;font-size:12px}
pre{background:var(--code);border-radius:8px;padding:10px 12px;margin:6px 0 0;white-space:pre-wrap;word-break:break-word}
ul.plain{margin:6px 0 0;padding-left:18px}
.bar-row{display:grid;grid-template-columns:minmax(0,1fr) 160px 70px;gap:12px;align-items:center;padding:7px 0;border-bottom:1px solid var(--line)}
.bar-row:last-child{border-bottom:0}
.bar-name{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.bar-name small{display:block;color:var(--muted);overflow:hidden;text-overflow:ellipsis}
.bar{height:8px;border-radius:99px;background:var(--line);overflow:hidden}
.bar span{display:block;height:100%;border-radius:99px;background:var(--info)}
.bar.flaky span{background:var(--flaky)}
.num{text-align:right;font-variant-numeric:tabular-nums;font-weight:600}
.toolbar{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:12px}
.chip{border:1px solid var(--line);background:var(--card);color:var(--ink);border-radius:999px;padding:6px 12px;cursor:pointer;font:inherit;font-size:13px}
.chip.active{background:var(--ink);color:var(--card);border-color:var(--ink)}
.search{margin-left:auto;border:1px solid var(--line);background:var(--card);color:var(--ink);border-radius:10px;padding:8px 12px;font:inherit;min-width:240px}
table{width:100%;border-collapse:collapse}
th,td{text-align:left;padding:10px 8px;border-bottom:1px solid var(--line);vertical-align:top}
th{font-size:12px;color:var(--muted);text-transform:uppercase;letter-spacing:.05em;position:sticky;top:0;background:var(--card)}
th.sortable{cursor:pointer;user-select:none}
tbody tr:hover{background:var(--hover)}
.pill{display:inline-block;font-size:12px;font-weight:600;padding:2px 8px;border-radius:999px}
.pill.pass{color:var(--pass);background:color-mix(in srgb,var(--pass) 12%,transparent)}
.pill.fail{color:var(--fail);background:color-mix(in srgb,var(--fail) 12%,transparent)}
.pill.flaky{color:var(--flaky);background:color-mix(in srgb,var(--flaky) 14%,transparent)}
.pill.skip{color:var(--muted);background:var(--code)}
td.file{color:var(--muted);font-size:12px}
details summary{cursor:pointer;color:var(--muted)}
.empty{color:var(--muted);padding:6px 0}
footer{margin-top:32px;text-align:center;color:var(--muted);font-size:12px}
.tabs{display:flex;gap:4px;border-bottom:1px solid var(--line);margin-bottom:24px}
.tab{display:flex;gap:8px;align-items:center;padding:10px 16px;color:var(--muted);text-decoration:none;font-weight:600;border-bottom:2px solid transparent;margin-bottom:-1px}
.tab:hover{color:var(--ink)}
.tab.active{color:var(--ink);border-bottom-color:var(--accent)}
.tab-n{font-size:11px;font-weight:700;padding:1px 7px;border-radius:999px;background:color-mix(in srgb,var(--fail) 14%,transparent);color:var(--fail)}
.panel-head{display:flex;justify-content:space-between;align-items:center;gap:16px;margin-bottom:16px}
.panel-head h2{font-size:18px;margin:0 0 2px}
.area-card{display:block;background:var(--card);border:1px solid var(--line);border-radius:var(--radius);box-shadow:var(--shadow);padding:20px;margin-bottom:20px;color:inherit;text-decoration:none;transition:border-color .15s,transform .15s}
.area-card:hover{border-color:var(--accent);transform:translateY(-1px)}
.area-card .l{color:var(--muted);font-size:12px;font-weight:600;text-transform:uppercase;letter-spacing:.05em}
.area-top{display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:12px}
.area-body{display:flex;gap:16px;align-items:center}
.area-go{margin-top:14px;color:var(--accent);font-weight:600}
@media print{.icon-btn,.toolbar,.tabs{display:none}.panel[hidden]{display:block}body{background:#fff}.card,.kpi,.area-card{box-shadow:none}details{display:block}details>*{display:block}}
`;

// ---------- pieces ----------

function donut(rate: number): string {
  const r = 34;
  const c = 2 * Math.PI * r;
  const cls = rate >= 0.95 ? "good" : rate >= 0.8 ? "warn" : "bad";
  return `<svg class="donut" viewBox="0 0 84 84" role="img" aria-label="Pass rate ${pct(rate)}">
<circle cx="42" cy="42" r="${r}" class="d-track"/>
<circle cx="42" cy="42" r="${r}" class="d-value ${cls}" stroke-dasharray="${(c * rate).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 42 42)"/>
<text x="42" y="48" text-anchor="middle">${pct(rate)}</text></svg>`;
}

function historyChart(history: RunSummary[]): string {
  const W = 12, GAP = 5, H = 64;
  const max = Math.max(...history.map((r) => r.total), 1);
  const bars = history.map((r, i) => {
    const x = i * (W + GAP);
    let y = H;
    const seg = (n: number, cls: string) => {
      if (!n) return "";
      const h = (n / max) * H;
      y -= h;
      return `<rect x="${x}" y="${y.toFixed(1)}" width="${W}" height="${h.toFixed(1)}" class="${cls}"/>`;
    };
    const tip = `${when(r.startedAt)} · ${r.passed} passed, ${r.flaky} flaky, ${r.failed} failed, ${r.skipped} skipped`;
    if (!r.total) {
      return `<g><title>${esc(when(r.startedAt))} · no tests ran</title><rect x="${x}" y="${H - 2}" width="${W}" height="2" class="s-skip"/></g>`;
    }
    return `<g><title>${esc(tip)}</title>${seg(r.passed, "s-pass")}${seg(r.flaky, "s-flaky")}${seg(r.failed, "s-fail")}${seg(r.skipped, "s-skip")}</g>`;
  });
  const width = Math.max(history.length, 20) * (W + GAP) - GAP; // room for 20 runs: bars keep their size
  return `<svg class="history" viewBox="0 0 ${width} ${H}" preserveAspectRatio="none" role="img" aria-label="Results of the last ${history.length} runs">${bars.join("")}</svg>`;
}

const areaTag = (area?: Area) => (area ? `<span class="tag">${AREA_LABEL[area]}</span> ` : "");

function findingCard(f: Finding, area?: Area): string {
  return `<div class="finding ${f.severity}"><div class="t">${areaTag(area)}${esc(f.title)}</div><div class="muted">${esc(f.evidence)}</div>${f.advice ? `<div class="a">→ ${esc(f.advice)}</div>` : ""}</div>`;
}

function failureGroup(g: FailureGroupView): string {
  const list = g.tests.map((t) => `<li>${esc(t.title)} <span class="muted">· ${esc(t.file)}</span></li>`).join("");
  const tests = g.tests.length > 5
    ? `<details><summary>${g.tests.length} tests</summary><ul class="plain">${list}</ul></details>`
    : `<ul class="plain">${list}</ul>`;
  return `<div class="group"><div class="group-head"><span class="tag fail">${g.tests.length} test${g.tests.length > 1 ? "s" : ""}</span><strong>${esc(g.label)}</strong>${g.file ? `<span class="muted">${esc(g.file)}</span>` : ""}</div>${g.error ? `<pre>${esc(g.error)}</pre>` : ""}${tests}</div>`;
}

function flakyRow(s: TestStats): string {
  return `<div class="bar-row"><div class="bar-name">${esc(s.title)}<small>${esc(s.file)} · ${s.flakyRuns} flaky, ${s.flips} flips in ${s.runs} runs</small></div><div class="bar flaky"><span style="width:${Math.max(4, s.score * 100).toFixed(0)}%"></span></div><div class="num">${pct(s.score)}</div></div>`;
}

function failingRow(s: TestStats, area?: Area): string {
  return `<div class="group"><div class="group-head">${areaTag(area)}<span class="tag fail">failing</span><strong>${esc(s.title)}</strong><span class="muted">${esc(s.file)}</span></div>${s.lastError ? `<pre>${esc(s.lastError)}</pre>` : ""}</div>`;
}

function slowRow(t: SlowTest, max: number): string {
  const tag = t.neverPassed ? ` · <span style="color:var(--flaky)">never passed</span>` : "";
  return `<div class="bar-row"><div class="bar-name">${esc(t.title)}<small>${esc(t.file)}${tag}</small></div><div class="bar"><span style="width:${Math.max(3, (t.medianMs / max) * 100).toFixed(0)}%"></span></div><div class="num">${esc(formatMs(t.medianMs))}</div></div>`;
}

function testRow(t: TestRecord): string {
  const s = STATUS[t.outcome];
  const text = `${t.title} ${t.file} ${t.project} ${t.error ?? ""}`.toLowerCase();
  const error = t.error
    ? `<details><summary>${esc(t.error.slice(0, 90))}${t.error.length > 90 ? "…" : ""}</summary><pre>${esc(t.error)}</pre></details>`
    : "";
  return `<tr data-status="${s.cls}" data-ms="${t.durationMs}" data-text="${esc(text)}"><td><span class="pill ${s.cls}">${s.label}</span></td><td>${esc(t.title)}${error}</td><td class="file">${esc(t.file)}${t.project ? `<br>${esc(t.project)}` : ""}</td><td class="num">${esc(formatMs(t.durationMs))}</td><td class="num">${t.retries}</td></tr>`;
}

// ---------- script ----------

const SCRIPT = `
(function () {
  var root = document.documentElement;
  try { var saved = localStorage.getItem("autokit-theme"); if (saved) root.setAttribute("data-theme", saved); } catch (e) {}
  document.getElementById("theme").addEventListener("click", function () {
    var current = root.getAttribute("data-theme");
    var dark = current ? current === "dark" : window.matchMedia("(prefers-color-scheme: dark)").matches;
    var next = dark ? "light" : "dark";
    root.setAttribute("data-theme", next);
    try { localStorage.setItem("autokit-theme", next); } catch (e) {}
  });

  var panels = [].slice.call(document.querySelectorAll(".panel"));
  var tabs = [].slice.call(document.querySelectorAll(".tab"));

  function show() {
    var name = (location.hash || "#overview").slice(1);
    if (!document.querySelector('.panel[data-panel="' + name + '"]')) name = "overview";
    panels.forEach(function (p) { p.hidden = p.getAttribute("data-panel") !== name; });
    tabs.forEach(function (t) {
      var on = t.getAttribute("data-tab") === name;
      t.classList.toggle("active", on);
      t.setAttribute("aria-selected", on ? "true" : "false");
    });
  }

  function setupTable(panel) {
    var tbody = panel.querySelector(".tests tbody");
    if (!tbody) return;
    var rows = [].slice.call(tbody.querySelectorAll("tr"));
    var search = panel.querySelector(".search");
    var count = panel.querySelector(".count");
    var chips = [].slice.call(panel.querySelectorAll(".chip[data-filter]"));
    var filter = "all";

    function apply() {
      var q = search.value.trim().toLowerCase(), shown = 0;
      rows.forEach(function (r) {
        var ok = (filter === "all" || r.getAttribute("data-status") === filter) && r.getAttribute("data-text").indexOf(q) >= 0;
        r.hidden = !ok;
        if (ok) shown++;
      });
      count.textContent = shown + " of " + rows.length;
    }

    chips.forEach(function (chip) {
      chip.addEventListener("click", function () {
        filter = chip.getAttribute("data-filter");
        chips.forEach(function (c) { c.classList.toggle("active", c === chip); });
        apply();
      });
    });
    search.addEventListener("input", apply);

    var dir = -1;
    panel.querySelector(".sort-duration").addEventListener("click", function () {
      rows.sort(function (a, b) { return dir * (Number(a.getAttribute("data-ms")) - Number(b.getAttribute("data-ms"))); });
      dir = -dir;
      rows.forEach(function (r) { tbody.appendChild(r); });
    });

    apply();
  }

  window.addEventListener("hashchange", function () { show(); window.scrollTo(0, 0); });
  panels.forEach(setupTable);
  show();
})();
`;

// ---------- panels ----------

function runStatus(r: { failed: number; flaky: number }) {
  return r.failed ? { cls: "fail", text: "Failed" } : r.flaky ? { cls: "flaky", text: "Passed with flaky tests" } : { cls: "pass", text: "Passed" };
}

function areaPanel(area: Area, d: ReportData | undefined): string {
  const label = AREA_LABEL[area];
  if (!d) return `<section class="card"><div class="empty">No ${label} tests in the recorded history.</div></section>`;

  const r = d.run;
  const status = runStatus(r);
  const maxSlow = Math.max(...d.slow.map((t) => t.medianMs), 1);
  const chip = (f: string, name: string, n: number) =>
    `<button class="chip${f === "all" ? " active" : ""}" data-filter="${f}">${name} <span class="muted">${n}</span></button>`;

  const analysis = d.findings.length
    ? d.findings.map((f) => findingCard(f)).join("") + (r.failed ? `<div class="muted">${d.unexplained} failure(s) not explained by a pattern</div>` : "")
    : `<div class="empty">${r.failed ? "No pattern found: look at the failures below individually." : "No failures in this run."}</div>`;

  return `
  <div class="panel-head">
    <div><h2>${label} tests</h2><div class="muted">Latest ${label} run ${esc(when(r.startedAt))}</div></div>
    <span class="badge ${status.cls}">${status.text}</span>
  </div>

  <section class="kpis">
    <div class="kpi ring">${donut(r.passRate)}<div><div class="l">Pass rate</div><div class="muted">${r.passed + r.flaky} of ${r.passed + r.flaky + r.failed} that ran</div></div></div>
    <div class="kpi"><div class="l">Tests</div><div class="v">${r.total}</div></div>
    <div class="kpi"><div class="l">Passed</div><div class="v pass">${r.passed}</div></div>
    <div class="kpi"><div class="l">Failed</div><div class="v fail">${r.failed}</div></div>
    <div class="kpi"><div class="l">Flaky</div><div class="v flaky">${r.flaky}</div></div>
    <div class="kpi"><div class="l">Skipped</div><div class="v skip">${r.skipped}</div></div>
    <div class="kpi"><div class="l">Test time</div><div class="v">${esc(formatMs(r.testTimeMs))}</div></div>
  </section>

  ${d.history.length > 1 ? `<section class="card"><h2>Last ${d.history.length} ${label} runs</h2>${historyChart(d.history)}
    <div class="legend"><span><i style="background:var(--pass)"></i>passed</span><span><i style="background:var(--flaky)"></i>flaky</span><span><i style="background:var(--fail)"></i>failed</span><span><i style="background:var(--skip)"></i>skipped</span></div></section>` : ""}

  <section class="card"><h2>Analysis</h2>${analysis}</section>

  ${d.failureGroups.length ? `<section class="card"><h2>Failures by cause</h2>${d.failureGroups.map(failureGroup).join("")}</section>` : ""}

  <div class="grid2">
    <section class="card"><h2>Flaky tests</h2>${d.flaky.length ? d.flaky.map((s) => flakyRow(s)).join("") : `<div class="empty">No flaky ${label} tests in the recorded history.</div>`}</section>
    <section class="card"><h2>Consistently failing</h2>${d.failing.length ? d.failing.map((s) => failingRow(s)).join("") : `<div class="empty">Nothing has failed in each of the last 3 runs.</div>`}</section>
  </div>

  ${d.slow.length ? `<section class="card"><h2>Slowest ${label} tests</h2>${d.slow.map((t) => slowRow(t, maxSlow)).join("")}</section>` : ""}

  <section class="card">
    <h2>All ${label} tests <span class="muted count"></span></h2>
    <div class="toolbar">
      ${chip("all", "All", r.total)}${chip("fail", "Failed", r.failed)}${chip("flaky", "Flaky", r.flaky)}${chip("pass", "Passed", r.passed)}${chip("skip", "Skipped", r.skipped)}
      <input class="search" type="search" placeholder="Search tests, files, errors…" aria-label="Search ${label} tests">
    </div>
    <table class="tests">
      <thead><tr><th>Status</th><th>Test</th><th>File</th><th class="sortable num sort-duration" title="Sort by duration">Duration ⇅</th><th class="num">Retries</th></tr></thead>
      <tbody>${d.tests.map(testRow).join("")}</tbody>
    </table>
  </section>`;
}

function areaCard(area: Area, d: ReportData | undefined): string {
  const label = AREA_LABEL[area];
  if (!d) return `<a class="area-card" href="#${area}"><div class="l">${label} tests</div><div class="empty">No ${label} tests recorded yet.</div></a>`;
  const r = d.run;
  const s = runStatus(r);
  return `<a class="area-card" href="#${area}">
    <div class="area-top"><div class="l">${label} tests</div><span class="badge ${s.cls}">${s.text}</span></div>
    <div class="area-body">${donut(r.passRate)}<div>
      <div><strong>${r.total}</strong> tests · ${r.passed} passed · ${r.failed} failed · ${r.flaky} flaky</div>
      <div class="muted">Latest run ${esc(when(r.startedAt))} · ${esc(formatMs(r.testTimeMs))}</div>
      <div class="muted">${d.flaky.length} flaky, ${d.failing.length} consistently failing in history</div>
    </div></div>
    <div class="area-go">Open ${label} details →</div>
  </a>`;
}

function overviewPanel(f: FullReport): string {
  const items = AREAS.flatMap((a) => {
    const d = f[a];
    return d ? [
      ...d.findings.filter((x) => x.severity === "high" || x.severity === "medium").map((x) => findingCard(x, a)),
      ...d.failing.map((s) => failingRow(s, a)),
    ] : [];
  });
  return `
  <div class="grid2">${AREAS.map((a) => areaCard(a, f[a])).join("")}</div>
  <section class="card"><h2>Needs attention</h2>${items.length ? items.join("") : `<div class="empty">Nothing needs attention: the latest runs are clean.</div>`}</section>`;
}

// ---------- page ----------

export function renderReport(f: FullReport): string {
  const latest = AREAS.map((a) => f[a]?.run).filter((r): r is RunSummary => !!r);
  const overall = latest.length
    ? runStatus({ failed: latest.reduce((n, r) => n + r.failed, 0), flaky: latest.reduce((n, r) => n + r.flaky, 0) })
    : { cls: "flaky", text: "No tests recorded" };
  const tab = (id: string, label: string, d?: ReportData) =>
    `<a class="tab" href="#${id}" data-tab="${id}" role="tab">${label}${d?.run.failed ? `<span class="tab-n">${d.run.failed}</span>` : ""}</a>`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(f.project)} · AutoKit report</title>
<style>${CSS}</style>
</head>
<body>
<div class="wrap">
  <header class="top">
    <div>
      <div class="eyebrow">AutoKit report</div>
      <h1>${esc(f.project)}</h1>
      <div class="muted">Generated ${esc(when(f.generatedAt))}</div>
    </div>
    <div class="top-right">
      <span class="badge ${overall.cls}">${overall.text}</span>
      <button id="theme" class="icon-btn" title="Switch light / dark" aria-label="Switch light or dark theme">◐</button>
    </div>
  </header>

  <nav class="tabs" role="tablist">
    ${tab("overview", "Overview")}${tab("ui", "UI", f.ui)}${tab("api", "API", f.api)}
  </nav>

  <div class="panel" data-panel="overview">${overviewPanel(f)}</div>
  <div class="panel" data-panel="ui">${areaPanel("ui", f.ui)}</div>
  <div class="panel" data-panel="api">${areaPanel("api", f.api)}</div>

  <footer>Generated by AutoKit · AddisVerify</footer>
</div>
<script>${SCRIPT}</script>
</body>
</html>
`;
}