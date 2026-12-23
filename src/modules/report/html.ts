import type { Finding } from "../analyze/patterns.js";
import type { TestStats } from "../flaky/analyze.js";
import type { TestRecord } from "../flaky/reporter.js";
import { formatMs, type SlowTest } from "../flaky/slow.js";
import {
  AREAS,
  AREA_LABEL,
  type Area,
  type FailureGroupView,
  type FullReport,
  type ModuleSummary,
  moduleKey,
  type OwnershipOptions,
  type PerfReport,
  type PerfScenarioView,
  type ReportData,
  type RunSummary,
} from "./data.js";
import { groupPerfFailures, type PerfFailureGroup, type PerfSummary } from "../perf/results.js";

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
.owner{border:1px solid var(--line);background:var(--card);color:var(--ink);border-radius:10px;padding:7px 10px;font:inherit;font-size:13px}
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
.grid-areas{display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:20px}
.perf-row{display:flex;gap:8px;align-items:center;padding:3px 0}
.minis{display:grid;grid-template-columns:repeat(auto-fit,minmax(110px,1fr));gap:10px;margin:4px 0 8px}
.mini{border:1px solid var(--line);border-radius:10px;padding:10px 12px}
.mini .l{color:var(--muted);font-size:11px;font-weight:600;text-transform:uppercase;letter-spacing:.05em}
.mini .v{font-size:18px;font-weight:700;font-variant-numeric:tabular-nums}
h3{font-size:12px;margin:18px 0 8px;color:var(--muted);text-transform:uppercase;letter-spacing:.05em}
ul.thr{list-style:none;margin:0;padding:0}
ul.thr li{display:flex;gap:8px;align-items:center;flex-wrap:wrap;padding:7px 0;border-bottom:1px solid var(--line)}
ul.thr li:last-child{border-bottom:0}
.budget{stroke:var(--fail);stroke-width:1.5;stroke-dasharray:4 3}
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
  const W = 12,
    GAP = 5,
    H = 64;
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
  const tests =
    g.tests.length > 5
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

// In a QA platform each row carries its product, module and team, for the filters
function ownerAttrs(t: { product?: string; module?: string; team?: string }): string {
  if (!t.product || !t.module) return "";
  return ` data-product="${esc(t.product)}" data-module="${esc(moduleKey(t))}" data-team="${esc(t.team ?? "")}"`;
}

function testRow(t: TestRecord): string {
  const s = STATUS[t.outcome];
  const text = `${t.title} ${t.file} ${t.project} ${t.team ?? ""} ${t.error ?? ""}`.toLowerCase();
  const error = t.error
    ? `<details><summary>${esc(t.error.slice(0, 90))}${t.error.length > 90 ? "…" : ""}</summary><pre>${esc(t.error)}</pre></details>`
    : "";
  const where = [t.project, t.team && `team ${t.team}`].filter(Boolean).join(" · ");
  return `<tr data-status="${s.cls}" data-ms="${t.durationMs}" data-text="${esc(text)}"${ownerAttrs(t)}><td><span class="pill ${s.cls}">${s.label}</span></td><td>${esc(t.title)}${error}</td><td class="file">${esc(t.file)}${where ? `<br>${esc(where)}` : ""}</td><td class="num">${esc(formatMs(t.durationMs))}</td><td class="num">${t.retries}</td></tr>`;
}

// Product, Module and Team drop-downs; each narrows the table below together with the chips and the search
function ownerSelects(o: OwnershipOptions | undefined, keys: (keyof OwnershipOptions)[]): string {
  if (!o) return "";
  const name = { products: "product", modules: "module", teams: "team" } as const; // also the row's data-* name
  return keys
    .filter((k) => o[k].length)
    .map(
      (k) =>
        `<select class="owner" data-key="${name[k]}" aria-label="Filter by ${name[k]}"><option value="">All ${name[k]}s</option>${o[
          k
        ]
          .map((v) => `<option value="${esc(v)}">${esc(v)}</option>`)
          .join("")}</select>`,
    )
    .join("");
}

// ---------- performance ----------

const ms = (n?: number) =>
  n === undefined ? "–" : n < 10 ? `${n.toFixed(1)}ms` : n < 1000 ? `${Math.round(n)}ms` : `${(n / 1000).toFixed(2)}s`;
const pctRate = (n: number) => `${(n * 100).toFixed(n > 0 && n < 0.01 ? 2 : 1)}%`;

const PERF_STATUS: Record<PerfSummary["status"], { cls: string; text: string }> = {
  pass: { cls: "pass", text: "Passed" },
  warn: { cls: "flaky", text: "Checks failed" },
  fail: { cls: "fail", text: "Thresholds failed" },
};

function thresholdValue(t: PerfSummary["thresholds"][number]): string {
  if (t.actual === undefined) return "";
  return t.unit === "ms" ? ms(t.actual) : t.unit === "%" ? pctRate(t.actual) : String(Math.round(t.actual * 100) / 100);
}

function perfFailureGroup(g: PerfFailureGroup): string {
  const n = g.checks.length;
  const list = g.checks
    .map((c) => `<li>${esc(c.name)} <span class="muted">· ${c.fails} of ${c.passes + c.fails} failed</span></li>`)
    .join("");
  const response = g.message
    ? `<pre>${esc(g.message)}</pre>`
    : `<div class="muted">The response wasn't captured: run the script with <code>autokit perf</code> to see what the API returned.</div>`;
  return `<div class="group"><div class="group-head"><span class="tag fail">${n} check${n > 1 ? "s" : ""}</span><strong>${esc(g.label)}</strong></div>${response}<ul class="plain">${list}</ul></div>`;
}

function p95Chart(v: PerfScenarioView): string {
  const W = 12,
    GAP = 5,
    H = 64;
  const budget = v.latest.thresholds.find((t) => t.metric === "http_req_duration" && /^p\(95\)\s*</.test(t.expr));
  const limit = budget ? Number(budget.expr.split("<")[1]) : NaN;
  const max = Math.max(...v.history.map((h) => h.latency.p95 ?? 0), Number.isFinite(limit) ? limit : 0, 1);
  const width = 20 * (W + GAP) - GAP;
  const bars = v.history.map((h, i) => {
    const bh = Math.max(1, ((h.latency.p95 ?? 0) / max) * H);
    const cls = h.status === "fail" ? "s-fail" : h.status === "warn" ? "s-flaky" : "s-pass";
    return `<g><title>${esc(when(h.finishedAt))} · p95 ${esc(ms(h.latency.p95))}</title><rect x="${i * (W + GAP)}" y="${(H - bh).toFixed(1)}" width="${W}" height="${bh.toFixed(1)}" class="${cls}"/></g>`;
  });
  const y = (H - (limit / max) * H).toFixed(1);
  const line = Number.isFinite(limit)
    ? `<line x1="0" x2="${width}" y1="${y}" y2="${y}" class="budget" vector-effect="non-scaling-stroke"><title>Budget: p95 under ${esc(ms(limit))}</title></line>`
    : "";
  return `<svg class="history" viewBox="0 0 ${width} ${H}" preserveAspectRatio="none" role="img" aria-label="p95 over the last ${v.history.length} runs">${bars.join("")}${line}</svg>`;
}

function perfCard(v: PerfScenarioView): string {
  const s = v.latest;
  const st = PERF_STATUS[s.status];
  const totalChecks = s.checks.passes + s.checks.fails;
  const mini = (l: string, val: string, cls = "") =>
    `<div class="mini"><div class="l">${l}</div><div class="v ${cls}">${esc(val)}</div></div>`;

  const thresholds = s.thresholds.length
    ? `<ul class="thr">${s.thresholds
        .map(
          (t) =>
            `<li><span class="pill ${t.ok ? "pass" : "fail"}">${t.ok ? "✓" : "✗"}</span><code>${esc(t.metric)}</code>${esc(t.expr)}${t.actual !== undefined ? `<span class="muted">· actual ${esc(thresholdValue(t))}</span>` : ""}</li>`,
        )
        .join("")}</ul>`
    : `<div class="empty">No thresholds defined.</div>`;

  const checks = s.checkList.length
    ? `<table><thead><tr><th>Check</th><th class="num">Passed</th><th class="num">Failed</th></tr></thead><tbody>${s.checkList
        .map(
          (c) =>
            `<tr><td>${esc(c.name)}</td><td class="num">${c.passes}</td><td class="num"${c.fails ? ' style="color:var(--fail)"' : ""}>${c.fails}</td></tr>`,
        )
        .join("")}</tbody></table>`
    : `<div class="empty">No checks in this scenario.</div>`;

  return `<section class="card">
  <div class="panel-head">
    <div><h2>${esc(s.scenario)} <span class="tag">${esc(s.profile ?? "custom")}</span></h2>
    <div class="muted">${esc(when(s.finishedAt))} · up to ${s.vusMax} VUs · ${esc(ms(s.durationMs))}</div></div>
    <span class="badge ${st.cls}">${st.text}</span>
  </div>
  <div class="minis">
    ${mini("p95", ms(s.latency.p95))}${mini("Median", ms(s.latency.med))}${mini("Average", ms(s.latency.avg))}${mini("Max", ms(s.latency.max))}
    ${mini("Requests", String(s.requests))}${mini("Req/s", s.rps.toFixed(1))}
    ${mini("Errors", pctRate(s.failedRate), s.failedRate ? "fail" : "pass")}
    ${mini("Checks", totalChecks ? pctRate(s.checks.passes / totalChecks) : "–", s.checks.fails ? "fail" : "pass")}
  </div>
  ${s.failures.length ? `<h3>Failures by cause</h3>${groupPerfFailures(s.failures).map(perfFailureGroup).join("")}` : ""}
  ${v.history.length > 1 ? `<h3>p95 over the last ${v.history.length} runs</h3>${p95Chart(v)}` : ""}
  <div class="grid2"><div><h3>Thresholds</h3>${thresholds}</div><div><h3>Checks</h3>${checks}</div></div>
</section>`;
}

function perfPanel(p: PerfReport | undefined): string {
  if (!p) {
    return `<section class="card"><div class="empty">No k6 results yet. Generate scripts with <code>autokit gen-k6</code>, then run a scenario from your project root: each run is saved to <code>.autokit/perf</code>.</div></section>`;
  }
  return p.scenarios.map(perfCard).join("");
}

function perfOverviewCard(p: PerfReport | undefined): string {
  if (!p)
    return `<a class="area-card" href="#perf"><div class="l">Performance</div><div class="empty">No k6 results recorded yet.</div></a>`;
  const st = p.failed ? PERF_STATUS.fail : p.warned ? PERF_STATUS.warn : PERF_STATUS.pass;
  const rows = p.scenarios
    .slice(0, 4)
    .map(
      (v) =>
        `<div class="perf-row"><span class="pill ${PERF_STATUS[v.latest.status].cls}">${v.latest.status === "pass" ? "✓" : "✗"}</span>${esc(v.latest.scenario)}<span class="muted">${esc(v.latest.profile ?? "")} · p95 ${esc(ms(v.latest.latency.p95))}</span></div>`,
    )
    .join("");
  const more = p.scenarios.length > 4 ? ` · ${p.scenarios.length} scenarios` : "";
  return `<a class="area-card" href="#perf">
    <div class="area-top"><div class="l">Performance</div><span class="badge ${st.cls}">${st.text}</span></div>
    ${rows}
    <div class="muted" style="margin-top:6px">Latest run ${esc(when(p.scenarios[0].latest.finishedAt))}${more}</div>
    <div class="area-go">Open performance details →</div>
  </a>`;
}

function perfAttention(p: PerfReport | undefined): string[] {
  return (p?.scenarios ?? [])
    .filter((v) => v.latest.status !== "pass")
    .map((v) => {
      const s = v.latest;
      const failed = s.thresholds.filter((t) => !t.ok);
      const evidence = failed.length
        ? failed
            .map((t) => `${t.metric} ${t.expr}${t.actual !== undefined ? ` (actual ${thresholdValue(t)})` : ""}`)
            .join(", ")
        : `${s.checks.fails} of ${s.checks.passes + s.checks.fails} checks failed`;
      const first = groupPerfFailures(s.failures)[0];
      return `<div class="finding ${s.status === "fail" ? "high" : "medium"}"><div class="t"><span class="tag">Performance</span> ${esc(s.scenario)}${s.profile ? ` (${esc(s.profile)})` : ""}: ${s.status === "fail" ? "thresholds failed" : "checks failed"}</div><div class="muted">${esc(evidence)}</div>${first?.message ? `<pre>${esc(first.message)}</pre>` : ""}</div>`;
    });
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

  function setupTable(section) {
    var tbody = section.querySelector("table tbody");
    if (!tbody) return;
    var rows = [].slice.call(tbody.querySelectorAll("tr"));
    var search = section.querySelector(".search");
    var count = section.querySelector(".count");
    var chips = [].slice.call(section.querySelectorAll(".chip[data-filter]"));
    var selects = [].slice.call(section.querySelectorAll("select.owner"));
    var filter = "all";

    function apply() {
      var q = search ? search.value.trim().toLowerCase() : "", shown = 0;
      rows.forEach(function (r) {
        var ok = (filter === "all" || r.getAttribute("data-status") === filter) &&
          (r.getAttribute("data-text") || "").indexOf(q) >= 0 &&
          selects.every(function (s) { return !s.value || r.getAttribute("data-" + s.getAttribute("data-key")) === s.value; });
        r.hidden = !ok;
        if (ok) shown++;
      });
      if (count) count.textContent = shown + " of " + rows.length;
    }

    chips.forEach(function (chip) {
      chip.addEventListener("click", function () {
        filter = chip.getAttribute("data-filter");
        chips.forEach(function (c) { c.classList.toggle("active", c === chip); });
        apply();
      });
    });
    if (search) search.addEventListener("input", apply);
    selects.forEach(function (s) { s.addEventListener("change", apply); });

    var dir = -1;
    var sort = section.querySelector(".sort-duration");
    if (sort) sort.addEventListener("click", function () {
      rows.sort(function (a, b) { return dir * (Number(a.getAttribute("data-ms")) - Number(b.getAttribute("data-ms"))); });
      dir = -dir;
      rows.forEach(function (r) { tbody.appendChild(r); });
    });

    apply();
  }

  window.addEventListener("hashchange", function () { show(); window.scrollTo(0, 0); });
  [].slice.call(document.querySelectorAll("section.filterable")).forEach(setupTable);
  show();
})();
`;

// ---------- panels ----------

function runStatus(r: { failed: number; flaky: number }) {
  return r.failed
    ? { cls: "fail", text: "Failed" }
    : r.flaky
      ? { cls: "flaky", text: "Passed with flaky tests" }
      : { cls: "pass", text: "Passed" };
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
    ? d.findings.map((f) => findingCard(f)).join("") +
      (r.failed ? `<div class="muted">${d.unexplained} failure(s) not explained by a pattern</div>` : "")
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

  ${
    d.history.length > 1
      ? `<section class="card"><h2>Last ${d.history.length} ${label} runs</h2>${historyChart(d.history)}
    <div class="legend"><span><i style="background:var(--pass)"></i>passed</span><span><i style="background:var(--flaky)"></i>flaky</span><span><i style="background:var(--fail)"></i>failed</span><span><i style="background:var(--skip)"></i>skipped</span></div></section>`
      : ""
  }

  <section class="card"><h2>Analysis</h2>${analysis}</section>

  ${d.failureGroups.length ? `<section class="card"><h2>Failures by cause</h2>${d.failureGroups.map(failureGroup).join("")}</section>` : ""}

  <div class="grid2">
    <section class="card"><h2>Flaky tests</h2>${d.flaky.length ? d.flaky.map((s) => flakyRow(s)).join("") : `<div class="empty">No flaky ${label} tests in the recorded history.</div>`}</section>
    <section class="card"><h2>Consistently failing</h2>${d.failing.length ? d.failing.map((s) => failingRow(s)).join("") : `<div class="empty">Nothing has failed in each of the last 3 runs.</div>`}</section>
  </div>

  ${d.slow.length ? `<section class="card"><h2>Slowest ${label} tests</h2>${d.slow.map((t) => slowRow(t, maxSlow)).join("")}</section>` : ""}

  <section class="card filterable">
    <h2>All ${label} tests <span class="muted count"></span></h2>
    <div class="toolbar">
      ${chip("all", "All", r.total)}${chip("fail", "Failed", r.failed)}${chip("flaky", "Flaky", r.flaky)}${chip("pass", "Passed", r.passed)}${chip("skip", "Skipped", r.skipped)}
      ${ownerSelects(d.ownership, ["products", "modules", "teams"])}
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
  if (!d)
    return `<a class="area-card" href="#${area}"><div class="l">${label} tests</div><div class="empty">No ${label} tests recorded yet.</div></a>`;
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

// One row per module, from its latest run, with a Team filter: how each team's modules are doing
function modulesCard(modules: ModuleSummary[] | undefined): string {
  if (!modules?.length) return "";
  const teams = [...new Set(modules.map((m) => m.team).filter((t): t is string => !!t))].sort();
  const row = (m: ModuleSummary) => {
    const s = runStatus(m);
    const ran = m.passed + m.flaky + m.failed;
    return `<tr${ownerAttrs(m)}><td><strong>${esc(m.product)}</strong> / ${esc(m.module)}</td><td>${m.team ? esc(m.team) : `<span class="muted">no team</span>`}</td><td><span class="pill ${s.cls}">${s.text}</span></td><td class="num">${ran ? pct(m.passRate) : "–"}</td><td class="num">${m.total}</td><td class="num">${m.failed}</td><td class="num">${m.flaky}</td><td class="file">${esc(when(m.startedAt))}</td></tr>`;
  };
  return `
  <section class="card filterable">
    <h2>By module <span class="muted count"></span></h2>
    ${teams.length ? `<div class="toolbar">${ownerSelects({ products: [], modules: [], teams }, ["teams"])}</div>` : ""}
    <table class="modules">
      <thead><tr><th>Module</th><th>Team</th><th>Status</th><th class="num">Pass rate</th><th class="num">Tests</th><th class="num">Failed</th><th class="num">Flaky</th><th>Latest run</th></tr></thead>
      <tbody>${modules.map(row).join("")}</tbody>
    </table>
  </section>`;
}

function overviewPanel(f: FullReport): string {
  const items = [
    ...AREAS.flatMap((a) => {
      const d = f[a];
      return d
        ? [
            ...d.findings.filter((x) => x.severity === "high" || x.severity === "medium").map((x) => findingCard(x, a)),
            ...d.failing.map((s) => failingRow(s, a)),
          ]
        : [];
    }),
    ...perfAttention(f.perf),
  ];
  return `
  <div class="grid-areas">${AREAS.map((a) => areaCard(a, f[a])).join("")}${perfOverviewCard(f.perf)}</div>
  ${modulesCard(f.modules)}
  <section class="card"><h2>Needs attention</h2>${items.length ? items.join("") : `<div class="empty">Nothing needs attention: the latest runs are clean.</div>`}</section>`;
}

// ---------- page ----------

export function renderReport(f: FullReport): string {
  const latest = AREAS.map((a) => f[a]?.run).filter((r): r is RunSummary => !!r);
  const failed = latest.reduce((n, r) => n + r.failed, 0) + (f.perf?.failed ?? 0);
  const warned = latest.reduce((n, r) => n + r.flaky, 0) + (f.perf?.warned ?? 0);
  const overall =
    !latest.length && !f.perf
      ? { cls: "flaky", text: "No results recorded" }
      : failed
        ? { cls: "fail", text: "Failed" }
        : warned
          ? { cls: "flaky", text: "Passed with warnings" }
          : { cls: "pass", text: "Passed" };
  const tab = (id: string, label: string, failCount = 0) =>
    `<a class="tab" href="#${id}" data-tab="${id}" role="tab">${label}${failCount ? `<span class="tab-n">${failCount}</span>` : ""}</a>`;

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
        ${tab("overview", "Overview")}${tab("ui", "UI", f.ui?.run.failed)}${tab("api", "API", f.api?.run.failed)}${tab("perf", "Performance", f.perf?.failed)}
  </nav>

  <div class="panel" data-panel="overview">${overviewPanel(f)}</div>
  <div class="panel" data-panel="ui">${areaPanel("ui", f.ui)}</div>
  <div class="panel" data-panel="api">${areaPanel("api", f.api)}</div>
  <div class="panel" data-panel="perf">${perfPanel(f.perf)}</div>

  <footer>Generated by AutoKit</footer>
</div>
<script>${SCRIPT}</script>
</body>
</html>
`;
}
