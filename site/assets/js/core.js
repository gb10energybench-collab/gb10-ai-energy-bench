// Data loading, scoring and the paper's comparisons. Every number on the site comes from here.

export const READINGS = { chip: 'Chip (package counter)', board: 'Board (DC_INPUT)', gpu: 'GPU counter', dcgm: 'DCGM GPU', cpu: 'CPU counters' };
export const SHORT = { chip: 'Chip', board: 'Board', gpu: 'GPU', dcgm: 'DCGM', cpu: 'CPU' };
export const RAILS = ['dc_input', 'sys_total', 'soc_pkg', 'cpu_gpu', 'cpu_p', 'cpu_e', 'gpu', 'vcore', 'prereg', 'dla'];
export const ENERGY_ORDER = ['chip', 'board', 'gpu', 'dcgm', 'cpu'];   // order of attempt.energy arrays

export const S = { goals: [], campaign: [], byId: new Map(), details: null, trust: null, meta: {} };

const cache = new Map();
export async function json(path, optional = false) {
  if (cache.has(path)) return cache.get(path);
  const p = fetch(path).then(r => { if (!r.ok) { if (optional) return null; throw new Error('missing ' + path); } return r.json(); })
    .catch(e => { if (optional) return null; throw e; });
  cache.set(path, p);
  return p;
}
export async function text(path, optional = false) {
  try { const r = await fetch(path); if (!r.ok) { if (optional) return null; throw new Error('missing ' + path); } return r.text(); }
  catch (e) { if (optional) return null; throw e; }
}

export async function loadCore() {
  const d = await json('data/goals.json');
  S.meta = { source: d.source, version: d.version };
  S.goals = d.goals.map(r => Object.fromEntries(d.keys.map((k, i) => [k, r[i]])));
  for (const g of S.goals) { g.flag = g.flag || ''; g.reason = g.reason || ''; g.precision = precisionOf(g.model); }
  S.byId = new Map(S.goals.map(g => [g.id, g]));
  S.campaign = S.goals.filter(g => g.experiment === 'Campaign' && !g.reason && g.engine !== 'llama.cpp');
}
export async function loadDetails() {
  if (S.details) return S.details;
  S.details = await json('data/details.json');
  return S.details;
}
export async function loadTrust() {
  if (S.trust) return S.trust;
  S.trust = await json('data/trust.json');
  return S.trust;
}
export const attemptsOf = id => (S.details && S.details[String(id)]) || null;

// ---------- small helpers
export const sum = a => a.reduce((p, q) => p + (q ?? 0), 0);
export const mean = a => a.length ? sum(a) / a.length : null;
export function quantile(a, q) { const s = a.filter(v => v != null && isFinite(v)).sort((x, y) => x - y); if (!s.length) return null; const i = (s.length - 1) * q, lo = Math.floor(i), hi = Math.ceil(i); return s[lo] + (s[hi] - s[lo]) * (i - lo); }
export const median = a => quantile(a, 0.5);
export function group(rows, f) { const m = new Map(); for (const r of rows) { const k = f(r); if (!m.has(k)) m.set(k, []); m.get(k).push(r); } return m; }
export function intersect(sets) { return sets.length ? new Set([...sets[0]].filter(k => sets.every(s => s.has(k)))) : new Set(); }
export const esc = v => String(v ?? '—').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export function fmt(v, d = 0) { if (v == null || !isFinite(v)) return '—'; const s = Math.abs(v).toLocaleString('en-US', { maximumFractionDigits: d, minimumFractionDigits: d }); return (v < 0 ? '−' : '') + s; }
export function signed(v, d = 0) { if (v == null || !isFinite(v)) return '—'; return (v > 0 ? '+' : '') + fmt(v, d); }
export function precisionOf(model) { return /FP8/.test(model) ? 'FP8' : /MXFP4/.test(model) ? 'MXFP4' : /Q8_0/.test(model) ? 'Q8' : 'bf16'; }
export const cfgName = g => g.model + ' · ' + g.engine;
export const rowKey = g => g.model + ' · ' + g.engine + ' · ' + g.workflow;
export const wfLabel = w => w === 'agentic' ? 'agent' : 'single call';

// ---------- scoring: each task counts once (mean over its repeated goals)
export function score(gs, m = 'chip') {
  const ts = [...group(gs, g => g.task).values()];
  const judgedTasks = ts.map(t => t.filter(g => g.correct != null)).filter(t => t.length);
  const avg = (a, k) => sum(a.map(g => g[k])) / a.length;
  const energy = gs.every(g => g[m] != null) ? sum(ts.map(t => avg(t, m))) : null;
  const ej = judgedTasks.every(t => t.every(g => g[m] != null)) ? sum(judgedTasks.map(t => avg(t, m))) : null;
  const ok = sum(judgedTasks.map(t => avg(t, 'correct')));
  const comp = sum(ts.map(t => avg(t, 'completed')));
  const tok = sum(ts.map(t => avg(t, 'tokens')));
  const sec = sum(ts.map(t => avg(t, 'seconds')));
  const j = gs.filter(g => g.correct != null);
  return {
    n: gs.length, tasks: ts.length, completed: sum(gs.map(g => g.completed)), judged: j.length, correct: sum(j.map(g => g.correct)),
    epg: energy == null || !ts.length ? null : energy / ts.length,
    epcg: energy == null || !comp ? null : energy / comp,
    epsg: ej == null || !ok ? null : ej / ok,
    success: judgedTasks.length ? 100 * ok / judgedTasks.length : null,
    jpt: energy == null || !tok ? null : energy / tok,
    spg: ts.length ? sec / ts.length : null,
    flag: gs.some(g => g.flag)
  };
}
export const tasksOf = gs => new Set(gs.map(g => g.task));

// one lever: A versus B on the tasks both ran
export function lever(fa, fb, m = 'chip', pool = S.campaign) {
  const A = pool.filter(fa), B = pool.filter(fb);
  const T = intersect([tasksOf(A), tasksOf(B)]);
  const a = score(A.filter(g => T.has(g.task)), m), b = score(B.filter(g => T.has(g.task)), m);
  const judgedShared = intersect([tasksOf(A.filter(g => g.correct != null)), tasksOf(B.filter(g => g.correct != null))]).size;
  return { a, b, tasks: T.size, judgedShared, change: a.epsg && b.epsg ? 100 * (b.epsg / a.epsg - 1) : null };
}
export const is = (model, engine, workflow) => g => g.model === model && g.engine === engine && g.workflow === workflow;

// the rows of the leaderboard: one per configuration and workflow, tasks shared by every row of that workflow
export function leaderboardRows(m = 'chip', { matched = true, filter = () => true } = {}) {
  const pool = S.campaign.filter(filter);
  const rows = [...group(pool, rowKey)].map(([name, gs]) => ({ name, gs, workflow: gs[0].workflow, model: gs[0].model, engine: gs[0].engine }));
  const commonBy = new Map();
  for (const w of ['linear', 'agentic']) commonBy.set(w, intersect(rows.filter(r => r.workflow === w).map(r => tasksOf(r.gs))));
  return rows.map(r => {
    const sub = matched ? r.gs.filter(g => commonBy.get(r.workflow).has(g.task)) : r.gs;
    const s = score(sub, m), board = score(sub, 'board');
    const tot = k => sum(sub.map(g => g[k]));
    const chipT = tot('chip'), gpuT = tot('gpu'), cpuT = tot('cpu');
    return { ...r, ...s, boardEpsg: board.epsg, share: chipT ? { gpu: gpuT / chipT, cpu: cpuT / chipT, rest: Math.max(0, 1 - (gpuT + cpuT) / chipT) } : null,
      dcgmRatio: gpuT ? tot('dcgm') / gpuT : null, common: commonBy.get(r.workflow).size };
  });
}

// the paper's headline comparisons, computed live
export function headlines() {
  const q4 = (p, w) => is('Qwen3 4B 2507 ' + p, 'vLLM', w);
  const prec = lever(q4('bf16', 'agentic'), q4('FP8', 'agentic'));
  const precLin = lever(q4('bf16', 'linear'), q4('FP8', 'linear'));
  const wf = [];
  for (const [name, gs] of group(S.campaign, cfgName)) {
    const [model, engine] = name.split(' · ');
    const L = lever(is(model, engine, 'linear'), is(model, engine, 'agentic'));
    if (L.a.epsg && L.b.epsg) wf.push({ name, model, engine, ratio: L.b.epsg / L.a.epsg, sJpt: L.a.jpt, aJpt: L.b.jpt, sS: L.a.success, aS: L.b.success, sE: L.a.epsg, aE: L.b.epsg });
  }
  const eng = {};
  for (const m of Object.keys(READINGS)) eng[m] = lever(is('Mistral 7B bf16', 'vLLM', 'linear'), is('Mistral 7B bf16', 'SGLang', 'linear'), m);
  return { prec, precLin, wf, eng };
}

// agreement bands of the trust figure
export const BANDS = [[0, 0.5, '<0.5 s'], [0.5, 1, '0.5 to 1 s'], [1, 2, '1 to 2 s'], [2, 4, '2 to 4 s'], [4, 8, '4 to 8 s'], [8, 16, '8 to 16 s'], [16, Infinity, '≥16 s']];
export function trustBands(rows) {
  const ok = rows.filter(r => !r[4] && r[3] != null);
  return BANDS.map(([lo, hi, label]) => { const v = ok.filter(r => r[2] >= lo && r[2] < hi).map(r => Math.abs(r[3])); return { label, n: v.length, q05: quantile(v, .05), med: median(v), q95: quantile(v, .95) }; });
}

// least squares line
export function fit(xs, ys) {
  const n = xs.length, mx = mean(xs), my = mean(ys);
  let sxy = 0, sxx = 0, syy = 0;
  for (let i = 0; i < n; i++) { sxy += (xs[i] - mx) * (ys[i] - my); sxx += (xs[i] - mx) ** 2; syy += (ys[i] - my) ** 2; }
  const k = sxy / sxx, c = my - k * mx;
  return { k, c, r2: (sxy * sxy) / (sxx * syy), n };
}
