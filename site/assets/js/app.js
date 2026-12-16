// GB10Bench single page application. Views are selected by the URL hash.
import { S, READINGS, SHORT, RAILS, ENERGY_ORDER, loadCore, loadDetails, loadTrust, attemptsOf, json, text,
  sum, mean, median, quantile, group, intersect, esc, fmt, signed, cfgName, rowKey, wfLabel, score, lever, is,
  leaderboardRows, headlines, trustBands, fit, tasksOf } from './core.js';
import { scatter, bands, stack, heatColor } from './charts.js';
import { runVerification } from './verify.js';
import { learnView } from './learn.js';

const $ = id => document.getElementById(id);
const view = () => $('view');
const COLORS = { chip: 'var(--chip)', board: 'var(--board)', gpu: 'var(--gpu)', dcgm: 'var(--dcgm)', cpu: 'var(--cpu)', rest: 'var(--rest)' };

// ---------- shared UI helpers
function head(eyebrow, title, lead) { return `<div class="eyebrow">${esc(eyebrow)}</div><h1>${title}</h1>${lead ? `<p class="lead">${lead}</p>` : ''}`; }
function select(id, label, opts, value) { return `<label>${esc(label)}<select id="${id}">${Object.entries(opts).map(([k, v]) => `<option value="${esc(k)}"${k === value ? ' selected' : ''}>${esc(v)}</option>`).join('')}</select></label>`; }
function cards(pairs) { return '<div class="cards">' + pairs.map(([k, v, s]) => `<div class="card"><small>${esc(k)}</small><b>${v}</b>${s ? `<small>${s}</small>` : ''}</div>`).join('') + '</div>'; }
// cells may be strings or {h: html, v: sort value}
function table(headers, rows, { id = '' } = {}) {
  const cell = c => typeof c === 'object' && c !== null ? `<td data-v="${esc(c.v)}"${c.left ? ' class="left"' : ''}>${c.h}</td>` : `<td>${c ?? '—'}</td>`;
  return `<div class="scroll"><table${id ? ` id="${id}"` : ''}><thead><tr>${headers.map(h => `<th scope="col" data-sort>${h}</th>`).join('')}</tr></thead><tbody>${rows.map(r => '<tr>' + r.map(cell).join('') + '</tr>').join('')}</tbody></table></div>`;
}
function sortable(root = document) {
  root.querySelectorAll('table').forEach(t => t.querySelectorAll('th[data-sort]').forEach((th, i) => th.onclick = () => {
    const body = t.tBodies[0], rows = [...body.rows], dir = th.dataset.dir === 'asc' ? -1 : 1;
    t.querySelectorAll('th').forEach(x => delete x.dataset.dir); th.dataset.dir = dir === 1 ? 'asc' : 'desc';
    const val = r => { const c = r.cells[i]; const v = c.dataset.v ?? c.textContent; const n = parseFloat(String(v).replace(/[−]/g, '-').replace(/[,%+]/g, '')); return isNaN(n) ? String(v) : n; };
    rows.sort((a, b) => { const x = val(a), y = val(b); return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y))) * dir; });
    rows.forEach(r => body.appendChild(r));
  }));
}
function csvDownload(rows, name) {
  const blob = new Blob([rows.map(r => r.map(v => '"' + String(v ?? '').replaceAll('"', '""') + '"').join(',')).join('\r\n')], { type: 'text/csv' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
const outcome = g => g.correct === 1 ? '<span class="tag good">correct</span>' : g.correct === 0 ? '<span class="tag bad">wrong</span>' : g.completed ? '<span class="tag">unjudged</span>' : '<span class="tag bad">failed</span>';
const flags = g => (g.reason ? `<span class="tag bad" title="left out of results">${esc(g.reason)}</span>` : '') + (g.flag ? g.flag.split(', ').map(f => `<span class="tag warn">${esc(f)}</span>`).join('') : '');
const rowLink = name => `<a href="#row/${encodeURIComponent(name)}">${esc(name.replace(' · agentic', '').replace(' · linear', ''))}</a>`;
const pctCell = v => ({ h: `<span class="${v < 0 ? 'neg' : v > 0 ? 'pos' : ''}">${signed(v, 0)}%</span>`, v });

// ---------- Home
function home() {
  const H = headlines();
  const r = H.wf.map(w => w.ratio), tok = H.wf.map(w => 100 * Math.abs(w.aJpt / w.sJpt - 1));
  const e = H.eng, flip = Math.sign(e.gpu.change) !== Math.sign(e.chip.change);
  const nTasks = tasksOf(S.campaign).size, nCfg = group(S.campaign, cfgName).size;
  fetch('data/dataset_counts.json').then(r => r.json()).then(c => { const el = document.getElementById('dscount'); if (el) el.innerHTML = `The <a href="https://huggingface.co/datasets/gb10energybench-collab/gb10bench">dataset</a> (release ${c.release}) holds ${fmt(c.raw_samples)} raw samples: ${fmt(c.energy_samples)} firmware counter, ${fmt(c.rail_samples)} rail and ${fmt(c.gpu_samples)} DCGM samples.`; }).catch(() => {});
  view().innerHTML = `<section class="hero"><div>${head('Open benchmark · one NVIDIA GB10 · fifteen readings', 'What does a <span class="grad">correct AI answer</span> cost in energy?', 'GB10Bench measures every goal an AI system was given on one NVIDIA GB10 machine, with fifteen energy readings per attempt, and charges failed attempts and wrong answers to the goals that succeeded. Compare models, precisions, serving engines and workflows, then check every number yourself.')}
    <div class="controls"><a href="#leaderboard"><button class="primary">Open the leaderboard</button></a><a href="#verify"><button>Verify the data</button></a><a href="#learn"><button>Reproduce the analysis in SQL</button></a></div></div>
    <div><img class="big" src="assets/logo.svg" alt="GB10Bench logo: a chip with an energy bolt, in orbit, with a goal flag"></div></section>
    ${cards([['Campaign goals', fmt(S.campaign.length)], ['Configurations', nCfg, 'models × precisions × engines'], ['Tasks', nTasks], ['Readings per attempt', '15', 'counters, rails and DCGM'], ['Workflows', '2', 'single call and agent']])}
    <p class="note" id="dscount"></p>
    <h2>Three findings, computed live from the data</h2>
    <div class="grid3">
      <div class="panel finding"><div class="eyebrow">Workflow</div><div class="big grad">${fmt(Math.min(...r), 1)}–${fmt(Math.max(...r), 1)}×</div><p>An agent used this much more chip energy per successful goal than a single call, across ${H.wf.length} configurations. Energy per output token differed by at most ${fmt(Math.max(...tok), 0)}%: agents cost more because they write more, not because each token costs more.</p><a href="#compare/workflow">See the comparison →</a></div>
      <div class="panel finding"><div class="eyebrow">Precision</div><div class="big grad">${fmt(-H.prec.change, 0)}% less</div><p>FP8 instead of bf16 for Qwen3 4B agents on vLLM, per successful goal at the chip, with ${fmt(H.prec.a.success, 0)}% → ${fmt(H.prec.b.success, 0)}% correct answers. For single calls: ${fmt(-H.precLin.change, 0)}% less.</p><a href="#compare/precision">See the comparison →</a></div>
      <div class="panel finding" id="pfind"><div class="eyebrow">Which reading</div><p class="status">Loading…</p></div>
    </div>
    <h2>Start here</h2>
    <div class="grid3">
      <div class="panel"><h3>🏁 Leaderboard</h3><p>One row per configuration and workflow, with the four goal counts beside energy per submitted, completed and successful goal, for any reading.</p><a href="#leaderboard">Open →</a></div>
      <div class="panel"><h3>🧪 Verify</h3><p>A verification engine re-derives the published numbers in your browser and checks every goal, attempt and reading for consistency.</p><a href="#verify">Run the checks →</a></div>
      <div class="panel"><h3>🛰️ Readings</h3><p>What each of the fifteen readings measures, which overlap, which to trust for how long a task, with live plots from every attempt.</p><a href="#readings">Read the guide →</a></div>
    </div>`;
  paperFinding();
}

// ---------- Leaderboard
function leaderboard() {
  view().innerHTML = head('Leaderboard', 'Energy per AI goal on one GB10', 'One row per configuration and workflow. Each goal carries the energy of its failed attempts; energy per successful goal also carries the energy of wrong answers. Lower is better at the same success rate.') +
    `<div id="paperlb"><p class="status">Loading the paper leaderboard…</p></div><h2>Explore all goals</h2><div class="controls">${select('m', 'Energy reading', READINGS, 'chip')}${select('wf', 'Workflow', { all: 'Both workflows', linear: 'Single call', agentic: 'Agent' }, 'all')}${select('eng', 'Engine', { all: 'Both engines', vLLM: 'vLLM', SGLang: 'SGLang' }, 'all')}${select('prec', 'Precision', { all: 'All precisions', bf16: 'bf16', FP8: 'FP8', MXFP4: 'MXFP4' }, 'all')}${select('cohort', 'Tasks', { matched: 'Shared by every row (fair)', all: 'All judged goals of each row' }, 'matched')}<label>Model<input id="q" placeholder="filter"></label><button id="dl">Download CSV</button></div><div id="out"></div>`;
  const render = () => {
    const m = $('m').value, f = g => ($('wf').value === 'all' || g.workflow === $('wf').value) && ($('eng').value === 'all' || g.engine === $('eng').value) && ($('prec').value === 'all' || g.precision === $('prec').value) && g.model.toLowerCase().includes($('q').value.toLowerCase());
    const rows = leaderboardRows(m, { matched: $('cohort').value === 'matched', filter: f }).sort((a, b) => (a.workflow > b.workflow ? -1 : a.workflow < b.workflow ? 1 : (a.epsg ?? 1e12) - (b.epsg ?? 1e12)));
    const pts = rows.filter(r => r.epsg > 0 && r.success != null).map(r => ({ x: r.success, y: r.epsg, color: r.workflow === 'agentic' ? 'var(--agent)' : 'var(--single)', shape: r.workflow === 'agentic' ? 'tri' : 'circle', r: 5, opacity: 0.95, title: `${r.name}: ${fmt(r.epsg)} J per successful goal, ${fmt(r.success, 0)}% correct`, href: '#row/' + encodeURIComponent(r.name) }));
    const front = pts.filter(p => !pts.some(q => q.x >= p.x && q.y <= p.y && (q.x > p.x || q.y < p.y))).sort((a, b) => a.x - b.x);
    const cols = ['Configuration', 'Workflow', 'Tasks', 'Submitted', 'Completed', 'Judged', 'Correct', 'Correct %', 'EpG (J)', 'EpCG (J)', `EpSG (J)`, 'Board EpSG (J)', 'J / token', 's / goal', 'Where the chip energy went', 'DCGM / GPU'];
    $('out').innerHTML = `<div class="panel chart"><b>Energy per successful goal against correct answers</b> <small class="status">${esc(READINGS[m])}, log scale. Dashed: the best observed trade offs. Click a point to open its goals.</small>${scatter({ points: pts, lines: front.length > 1 ? [{ points: front.map(p => [p.x, p.y]), color: 'var(--accent)', dash: '5 5' }] : [], ylog: true, xlabel: 'share of judged goals answered correctly (%)', ylabel: 'J per successful goal', height: 300, aria: 'energy per successful goal versus success rate' })}<div class="legend"><span><i style="background:var(--single);border-radius:50%"></i>single call</span><span><i style="background:var(--agent)"></i>agent</span></div></div>` +
      table(cols, rows.map(r => [{ h: rowLink(r.name) + (r.flag ? ' <span class="tag warn" title="contains a flagged session or tool fault task">⚑</span>' : ''), v: r.name, left: true },
        { h: `<span class="${r.workflow === 'agentic' ? 'agent' : 'single'}">${wfLabel(r.workflow)}</span>`, v: r.workflow }, r.tasks, r.n, r.completed, r.judged, r.correct, { h: fmt(r.success, 0), v: r.success },
        { h: fmt(r.epg), v: r.epg }, { h: fmt(r.epcg), v: r.epcg }, { h: `<b>${fmt(r.epsg)}</b>`, v: r.epsg }, { h: fmt(r.boardEpsg), v: r.boardEpsg }, { h: fmt(r.jpt, 2), v: r.jpt }, { h: fmt(r.spg, 1), v: r.spg },
        { h: r.share ? stack([{ v: r.share.gpu, color: COLORS.gpu, title: 'GPU ' + fmt(100 * r.share.gpu, 0) + '%' }, { v: r.share.cpu, color: COLORS.cpu, title: 'CPU ' + fmt(100 * r.share.cpu, 0) + '%' }, { v: r.share.rest, color: COLORS.rest, title: 'rest of chip ' + fmt(100 * r.share.rest, 0) + '%' }]) : '—', v: r.share?.gpu },
        { h: fmt(100 * r.dcgmRatio, 1) + '%', v: r.dcgmRatio }])) +
      `<div class="legend"><span><i style="background:var(--gpu)"></i>GPU</span><span><i style="background:var(--cpu)"></i>CPU</span><span><i style="background:var(--rest)"></i>rest of chip</span></div>
      <div class="note"><b>How to read this table.</b> Counts are actual goals. EpG divides the energy by submitted goals, EpCG by completed goals, EpSG uses judged goals and divides by correct answers. ${$('cohort').value === 'matched' ? `In fair mode every row uses only the tasks that every visible row ran in its workflow (${rows.find(r => r.workflow === 'linear')?.common ?? '—'} for single calls, ${rows.find(r => r.workflow === 'agentic')?.common ?? '—'} for agents), and each task counts once, so a task that ran more often weighs no more.` : 'In this mode each row uses all its judged goals; rows are not directly comparable.'} ⚑ marks a flagged session (the first vLLM Mistral 7B session, whose CPU power rose) or the seven tasks whose agents ran without tools. Excluded goals are left out (<a href="#trust">why</a>).</div>`;
    sortable($('out'));
    $('dl').onclick = () => csvDownload([cols.slice(0, 14), ...rows.map(r => [r.name.replace(/ · (agentic|linear)$/, ''), wfLabel(r.workflow), r.tasks, r.n, r.completed, r.judged, r.correct, r.success?.toFixed(1), r.epg?.toFixed(1), r.epcg?.toFixed(1), r.epsg?.toFixed(1), r.boardEpsg?.toFixed(1), r.jpt?.toFixed(3), r.spg?.toFixed(2)])], 'gb10bench_leaderboard.csv');
  };
  view().querySelectorAll('select,input').forEach(n => n.oninput = render); render();
  paperBoard();
}

function rowView(name) {
  const gs = S.campaign.filter(g => rowKey(g) === name);
  if (!gs.length) { view().innerHTML = head('Row', 'Not found', ''); return; }
  const s = score(gs);
  const byTask = [...group(gs, g => g.task)].map(([t, x]) => [{ h: `<a href="#tasks/${encodeURIComponent(t)}">${esc(t)}</a>`, v: t, left: true }, esc(x[0].category), x.length, sum(x.map(g => g.correct ?? 0)) + ' / ' + x.filter(g => g.correct != null).length, { h: fmt(mean(x.map(g => g.chip))), v: mean(x.map(g => g.chip)) }, { h: fmt(mean(x.map(g => g.board))), v: mean(x.map(g => g.board)) }, { h: fmt(mean(x.map(g => g.seconds)), 1), v: mean(x.map(g => g.seconds)) }]);
  view().innerHTML = head('Leaderboard row', esc(name.replace(' · agentic', ' · agent').replace(' · linear', ' · single call')), 'Every kept campaign goal of this row, including tasks outside the shared set.') +
    cards([['Goals', s.n], ['Correct / judged', s.correct + ' / ' + s.judged], ['EpSG, chip (this row only)', fmt(s.epsg) + ' J'], ['J per output token', fmt(s.jpt, 2)]]) +
    '<h2>Per task</h2>' + table(['Task', 'Category', 'Goals', 'Correct', 'Mean chip J', 'Mean board J', 'Mean s'], byTask) + '<h2>Goals</h2>' + goalTable(gs);
  sortable();
}

// ---------- Compare
const PRESETS = {
  precision: ['Qwen3 4B 2507 bf16 · vLLM · agentic', 'Qwen3 4B 2507 FP8 · vLLM · agentic', 'Precision: bf16 to FP8, agent'],
  precisionsingle: ['Qwen3 4B 2507 bf16 · vLLM · linear', 'Qwen3 4B 2507 FP8 · vLLM · linear', 'Precision: bf16 to FP8, single call'],
  workflow: ['Qwen3 4B 2507 FP8 · vLLM · linear', 'Qwen3 4B 2507 FP8 · vLLM · agentic', 'Workflow: single call to agent'],
  engine: ['Mistral 7B bf16 · vLLM · linear', 'Mistral 7B bf16 · SGLang · linear', 'Engine: vLLM to SGLang, single call'],
  engineagent: ['Mistral 7B bf16 · vLLM · agentic', 'Mistral 7B bf16 · SGLang · agentic', 'Engine: vLLM to SGLang, agent'],
  model: ['Mistral Small 3.2 24B 2506 bf16 · vLLM · linear', 'Qwen3 30B A3B 2507 FP8 · vLLM · linear', 'Model: dense 24B to 30B mixture of experts']
};
function compare(preset) {
  const names = [...new Set(S.campaign.map(rowKey))].sort();
  const opts = Object.fromEntries(names.map(n => [n, n.replace(' · agentic', ' · agent').replace(' · linear', ' · single call')]));
  const [a0, b0] = PRESETS[preset] || PRESETS.precision;
  view().innerHTML = head('Compare', 'Change one thing, measure it five ways', 'Pick two rows or a preset lever. Both sides use only the tasks they share, each task counted once. The same decision is shown with every reading, so you can see where a GPU only measurement would agree and where it would not.') +
    `<div class="chips" id="presets">${Object.entries(PRESETS).map(([k, v]) => `<button data-p="${k}"${k === (preset || 'precision') ? ' class="on"' : ''}>${esc(v[2])}</button>`).join('')}</div>
    <div class="controls">${select('A', 'A', opts, a0)}${select('B', 'B', opts, b0)}</div><div id="cmp"></div>`;
  const render = () => {
    const A = $('A').value, B = $('B').value, fa = g => rowKey(g) === A, fb = g => rowKey(g) === B;
    const res = Object.fromEntries(Object.keys(READINGS).map(m => [m, lever(fa, fb, m)]));
    const c = res.chip, dir = Object.fromEntries(Object.entries(res).map(([m, r]) => [m, Math.sign(r.change ?? 0)]));
    const disagree = dir.chip !== dir.gpu || dir.chip !== dir.dcgm;
    // per task change in chip energy per goal (mean), on shared tasks
    const GA = S.campaign.filter(fa), GB = S.campaign.filter(fb), T = intersect([tasksOf(GA), tasksOf(GB)]);
    const per = [...T].map(t => { const ea = mean(GA.filter(g => g.task === t).map(g => g.chip)), eb = mean(GB.filter(g => g.task === t).map(g => g.chip)); return { t, ch: 100 * (eb / ea - 1) }; }).filter(x => isFinite(x.ch)).sort((x, y) => x.ch - y.ch);
    $('cmp').innerHTML = cards([['Shared tasks', c.tasks], ['Shared judged tasks', c.judgedShared + (c.judgedShared < 10 ? ' ⚠' : '')], ['Correct answers, A → B', `${fmt(c.a.success, 0)}% → ${fmt(c.b.success, 0)}%`], ['Chip EpSG change', `<span class="${c.change < 0 ? 'neg' : 'pos'}">${signed(c.change, 0)}%</span>`]]) +
      (disagree ? `<div class="note"><b>The readings disagree on the direction.</b> The chip says ${signed(res.chip.change, 0)}%, the GPU counter ${signed(res.gpu.change, 0)}%, DCGM ${signed(res.dcgm.change, 0)}% and the CPU ${signed(res.cpu.change, 0)}%. The difference sits outside the GPU, so a lab that measures only the GPU would reach the opposite conclusion.</div>` : `<div class="note">All readings agree on the direction of the change.</div>`) +
      (c.judgedShared < 10 ? '<div class="note">⚠ Fewer than ten shared judged tasks: treat this energy per successful goal as uncertain.</div>' : '') +
      table(['Reading', 'A: J per successful goal', 'B: J per successful goal', 'Change, B from A', 'A: J per goal', 'B: J per goal'], Object.entries(res).map(([m, r]) => [{ h: `<b>${esc(READINGS[m])}</b>`, v: m, left: true }, { h: fmt(r.a.epsg), v: r.a.epsg }, { h: fmt(r.b.epsg), v: r.b.epsg }, pctCell(r.change), { h: fmt(r.a.epg), v: r.a.epg }, { h: fmt(r.b.epg), v: r.b.epg }])) +
      `<div class="panel chart"><b>Change in chip energy per goal, task by task</b> <small class="status">Each dot is one shared task; below zero means B used less. A few tasks can drive a total.</small>${scatter({ points: per.map((x, i) => ({ x: i + 1, y: x.ch, color: x.ch < 0 ? 'var(--good)' : 'var(--bad)', r: 4, opacity: .9, title: `${x.t}: ${signed(x.ch, 0)}%`, href: '#tasks/' + encodeURIComponent(x.t) })), lines: [{ points: [[0, 0], [per.length + 1, 0]], color: 'var(--sub)', dash: '3 3' }], xlabel: 'shared tasks, sorted', ylabel: 'change in chip J per goal (%)', height: 260, aria: 'per task change' })}</div>`;
    sortable($('cmp'));
  };
  $('A').onchange = $('B').onchange = () => { document.querySelectorAll('#presets button').forEach(b => b.classList.remove('on')); render(); };
  document.querySelectorAll('#presets button').forEach(b => b.onclick = () => { const p = PRESETS[b.dataset.p]; $('A').value = p[0]; $('B').value = p[1]; document.querySelectorAll('#presets button').forEach(x => x.classList.toggle('on', x === b)); render(); });
  render();
}

// ---------- Tasks
function tasks(arg) {
  if (arg) {
    const t = decodeURIComponent(arg), gs = S.goals.filter(g => g.task === t && g.experiment === 'Campaign');
    const by = [...group(gs.filter(g => !g.reason), rowKey)].map(([n, x]) => [{ h: rowLink(n), v: n, left: true }, wfLabel(x[0].workflow), x.length, sum(x.map(g => g.correct ?? 0)) + ' / ' + x.filter(g => g.correct != null).length, { h: fmt(mean(x.map(g => g.chip))), v: mean(x.map(g => g.chip)) }, { h: fmt(mean(x.map(g => g.seconds)), 1), v: mean(x.map(g => g.seconds)) }, { h: fmt(mean(x.map(g => g.tokens))), v: mean(x.map(g => g.tokens)) }]);
    view().innerHTML = head('Task', esc(t), `Category: ${esc(gs[0]?.category)}. Every configuration's result on this task, then every campaign goal.`) + table(['Configuration', 'Workflow', 'Goals', 'Correct', 'Mean chip J', 'Mean s', 'Mean tokens'], by) + '<h2>Goals</h2>' + goalTable(gs);
    sortable(); suitePanel(t); return;
  }
  view().innerHTML = head('Task suite', 'Every task, every configuration', 'The heat map shows the mean chip energy per goal for each task and configuration (teal is low, red is high, empty means not run). Click a task for its details.') +
    `<div class="controls">${select('wf', 'Workflow', { linear: 'Single call', agentic: 'Agent' }, 'linear')}${select('m', 'Reading', READINGS, 'chip')}</div><div id="out"></div>`;
  const render = () => {
    const wf = $('wf').value, m = $('m').value, pool = S.campaign.filter(g => g.workflow === wf);
    const cfgs = [...new Set(pool.map(cfgName))].sort(), ts = [...new Set(S.campaign.map(g => g.task))].sort();
    const cell = (t, c) => { const x = pool.filter(g => g.task === t && cfgName(g) === c); return x.length ? mean(x.map(g => g[m])) : null; };
    const all = ts.flatMap(t => cfgs.map(c => cell(t, c))).filter(v => v > 0), lo = quantile(all, .02), hi = quantile(all, .98);
    const rows = [...group(S.campaign, g => g.task)].sort(([a], [b]) => a.localeCompare(b));
    $('out').innerHTML = `<div class="scroll"><table class="heat"><thead><tr><th>Task</th>${cfgs.map(c => `<th title="${esc(c)}">${esc(c.replace(' · vLLM', '').replace(' · SGLang', ' (SGLang)'))}</th>`).join('')}</tr></thead><tbody>${ts.map(t => `<tr><td><a href="#tasks/${encodeURIComponent(t)}">${esc(t)}</a></td>${cfgs.map(c => { const v = cell(t, c); return `<td style="background:${heatColor(v, lo, hi)}" title="${esc(t)} · ${esc(c)}: ${v == null ? 'not run' : fmt(v) + ' J per goal'}"></td>`; }).join('')}</tr>`).join('')}</tbody></table></div>
      <h2>All tasks</h2>` + table(['Task', 'Category', 'Single call goals', 'Agent goals', 'Judged', 'Correct', 'Correct %', 'Mean chip J', 'Note'], rows.map(([t, gs]) => { const j = gs.filter(g => g.correct != null); return [{ h: `<a href="#tasks/${encodeURIComponent(t)}">${esc(t)}</a>`, v: t, left: true }, esc(gs[0].category), gs.filter(g => g.workflow === 'linear').length, gs.filter(g => g.workflow === 'agentic').length, j.length, sum(j.map(g => g.correct)), { h: j.length ? fmt(100 * sum(j.map(g => g.correct)) / j.length, 0) : '—', v: j.length ? sum(j.map(g => g.correct)) / j.length : -1 }, { h: fmt(mean(gs.map(g => g.chip))), v: mean(gs.map(g => g.chip)) }, gs.some(g => g.flag.includes('Tool fault')) ? '<span class="tag warn">agents had no tools</span>' : '']; }));
    sortable($('out'));
  };
  view().querySelectorAll('select').forEach(n => n.onchange = render); render();
}


// the exact task definition from the published suite (data/suite/)
async function suitePanel(id) {
  const T = await json('data/suite/tasks.json', true), R = (await json('data/suite/rubrics.json', true)) || [], v = await json('data/suite/version.json', true);
  const t = (T || []).find(x => x.id === id); if (!t) return;
  const show = x => typeof x === 'object' ? `<pre>${esc(JSON.stringify(x, null, 1))}</pre>` : esc(x);
  const rub = R.find(r => r.task_category === t.category);
  const h = document.querySelector('#view h1'); if (!h) return;
  (h.nextElementSibling || h).insertAdjacentHTML('afterend', `<div class="panel"><div class="eyebrow">What exactly was run · suite ${esc(v?.suite)} (${esc(v?.fingerprint)})</div><h3>${esc(t.name || t.id)}</h3><p>${esc(t.description || '')}</p><h3>Prompt</h3><pre>${esc(t.prompt ?? '—')}</pre><h3>How success is decided</h3>${show(t.expectation ?? 'judge with the category rubric')}${rub ? `<h3>Judge rubric (${esc(t.category)})</h3>${show(rub.rubric || rub.judge_method)}` : ''}<details><summary><b>Full task definition</b></summary>${show(t)}</details></div>`);
}

// ---------- Agents
async function agents() {
  view().innerHTML = head('Inside an agent goal', 'Where an agent spends its energy', 'Every agent attempt has a planning, an execution and a synthesis phase. The firmware counter samples give the chip, GPU and CPU energy of each phase.') + '<p class="status">Loading attempt details…</p>';
  await loadDetails();
  const pool = S.campaign.filter(g => g.workflow === 'agentic');
  const acc = new Map();
  let cover = [];
  for (const g of pool) {
    const aa = attemptsOf(g.id) || [];
    for (const a of aa) {
      const ps = a.phases || []; if (!ps.length) continue;
      cover.push(sum(ps.map(p => p.pkg_J)) / a.energy[0]);
      for (const p of ps) { const k = cfgName(g) + '|' + p.phase; const o = acc.get(k) || { s: 0, chip: 0, gpu: 0, cpu: 0 }; o.s += p.s; o.chip += p.pkg_J; o.gpu += p.gpu_J; o.cpu += (p.cpup_J || 0) + (p.cpue_J || 0); acc.set(k, o); }
    }
  }
  const cfgs = [...new Set(pool.map(cfgName))].sort(), PH = ['planning', 'execution', 'synthesis'], PC = { planning: 'var(--accent2)', execution: 'var(--accent)', synthesis: 'var(--gold)' };
  const rows = cfgs.map(c => { const v = PH.map(p => acc.get(c + '|' + p) || { s: 0, chip: 0, gpu: 0, cpu: 0 }); const ts = sum(v.map(x => x.s)), tc = sum(v.map(x => x.chip)); const W = v.map(x => x.s ? x.chip / x.s : null); return { c, v, ts, tc, W, spread: 100 * (Math.max(...W) / Math.min(...W) - 1) }; });
  view().innerHTML = head('Inside an agent goal', 'Where an agent spends its energy', 'Every agent attempt has a planning, an execution and a synthesis phase. The firmware counter samples give the chip, GPU and CPU energy of each phase.') +
    cards([['Agent attempts with phases', fmt(cover.length)], ['Phase energy / attempt energy (median)', fmt(100 * median(cover), 1) + '%', 'the phases cover the attempt'], ['Largest power difference between phases', fmt(Math.max(...rows.map(r => r.spread)), 0) + '%', 'within one configuration']]) +
    table(['Configuration', 'Share of time', 'Share of chip energy', 'Planning W', 'Execution W', 'Synthesis W', 'Execution % of time'], rows.map(r => [{ h: esc(r.c), v: r.c, left: true }, stack(PH.map((p, i) => ({ v: r.v[i].s, color: PC[p], title: p + ' ' + fmt(100 * r.v[i].s / r.ts, 0) + '% of time' }))), stack(PH.map((p, i) => ({ v: r.v[i].chip, color: PC[p], title: p + ' ' + fmt(100 * r.v[i].chip / r.tc, 0) + '% of energy' }))), ...r.W.map(w => ({ h: fmt(w, 1), v: w })), { h: fmt(100 * r.v[1].s / r.ts, 0) + '%', v: r.v[1].s / r.ts }])) +
    `<div class="legend">${PH.map(p => `<span><i style="background:${PC[p]}"></i>${p}</span>`).join('')}</div>
    <div class="note"><b>Energy follows time.</b> Chip power hardly changes between phases, so an agent spends energy in proportion to how long each phase runs. To make an agent cheaper, make it shorter.</div>
    <h2>Price of failure</h2><p>Share of chip energy spent on failed attempts inside goals (retries), and on goals whose final answer was wrong, among judged goals.</p>` +
    table(['Configuration', 'Workflow', 'Goals', 'Energy on failed attempts', 'Energy on wrong answers', 'Mean attempts'], [...group(S.campaign, rowKey)].map(([n, gs]) => { const aa = gs.flatMap(g => attemptsOf(g.id) || []); const fail = sum(aa.filter(a => a.outcome !== 'success').map(a => a.energy[0])), tot = sum(aa.map(a => a.energy[0])); const j = gs.filter(g => g.correct != null); const wrong = sum(j.filter(g => g.correct === 0).map(g => g.chip)) / (sum(j.map(g => g.chip)) || 1); return [{ h: rowLink(n), v: n, left: true }, wfLabel(gs[0].workflow), gs.length, { h: fmt(100 * fail / (tot || 1), 1) + '%', v: fail / (tot || 1) }, { h: fmt(100 * wrong, 0) + '%', v: wrong }, { h: fmt(aa.length / gs.length, 2), v: aa.length / gs.length }]; }));
  sortable();
}

// ---------- Goals
function goalTable(gs) {
  return table(['Goal', 'Configuration', 'Workflow', 'Task', 'Experiment', 'Outcome', 'Chip J', 'Board J', 's', 'Notes', 'Report'], gs.slice(0, 400).map(g => [{ h: `<a href="#goal/${g.id}">${g.id}</a>`, v: g.id }, { h: esc(cfgName(g)), v: cfgName(g), left: true }, wfLabel(g.workflow), { h: esc(g.task), v: g.task, left: true }, esc(g.experiment), outcome(g), { h: fmt(g.chip), v: g.chip }, { h: fmt(g.board), v: g.board }, { h: fmt(g.seconds, 1), v: g.seconds }, flags(g), { h: `<a href="reports/goal_${g.id}.html" target="_blank" rel="noopener">open</a>`, v: g.id }])) + (gs.length > 400 ? `<p class="status">Showing 400 of ${gs.length}. Narrow the search to see the rest.</p>` : '');
}
function goals() {
  view().innerHTML = head('Goals', 'Explore every goal', 'All 1,689 goals in the release, including excluded ones with their reason, the timeout experiment, the pilot and the rerun. Open a goal to see its attempts, readings, checks and phases.') +
    `<div class="controls"><label>Search<input id="q" placeholder="goal id, task, model, engine, flag…" size="40"></label>${select('ex', 'Experiment', { all: 'All', Campaign: 'Campaign', Retries: 'Timeout experiment', Rerun: 'Rerun', 'Pilot or calibration': 'Pilot or calibration' }, 'all')}${select('oc', 'Outcome', { all: 'All', correct: 'Correct', wrong: 'Wrong', unjudged: 'Unjudged', failed: 'Failed', excluded: 'Excluded' }, 'all')}</div><p id="n" class="status"></p><div id="out"></div>`;
  const render = () => {
    const q = $('q').value.toLowerCase(), ex = $('ex').value, oc = $('oc').value;
    const gs = S.goals.filter(g => (ex === 'all' || g.experiment === ex) && (oc === 'all' || (oc === 'correct' && g.correct === 1) || (oc === 'wrong' && g.correct === 0) || (oc === 'unjudged' && g.correct == null && g.completed) || (oc === 'failed' && !g.completed) || (oc === 'excluded' && g.reason)) && [g.id, g.task, g.model, g.engine, g.workflow, g.flag, g.reason, g.category].join(' ').toLowerCase().includes(q));
    $('n').textContent = fmt(gs.length) + ' goals'; $('out').innerHTML = goalTable(gs); sortable($('out'));
  };
  view().querySelectorAll('select,input').forEach(n => n.oninput = render); render();
}
async function goal(id) {
  const g = S.byId.get(+id);
  if (!g) { view().innerHTML = head('Goal', 'Not found', 'No goal with that id in this release.'); return; }
  view().innerHTML = head('Goal ' + g.id, esc(g.task), `${esc(g.model)} · ${esc(g.engine)} · ${wfLabel(g.workflow)} · ${esc(g.experiment)} ${flags(g)}`) +
    cards([['Outcome', outcome(g)], ['Chip energy, all attempts', fmt(g.chip) + ' J'], ['Board energy', fmt(g.board) + ' J'], ['GPU / DCGM', fmt(g.gpu) + ' / ' + fmt(g.dcgm) + ' J'], ['CPU', fmt(g.cpu) + ' J'], ['Task time', fmt(g.seconds, 1) + ' s'], ['Output tokens', fmt(g.tokens)]]) + `<div class="note"><a href="reports/goal_${g.id}.html" target="_blank" rel="noopener"><b>Full GoalMeter report for goal ${g.id} →</b></a> every model call, idle and dynamic energy of each meter, the agent's CPU energy by phase, memory traffic, temperature, and the 27 laws checked on this goal.</div>` + '<div id="det"><p class="status">Loading attempts…</p></div>';
  await loadDetails();
  const aa = attemptsOf(g.id);
  if (!aa) { $('det').innerHTML = '<p>No attempt details for this goal.</p>'; return; }
  const T = sum(aa.map(a => a.seconds)), PC = { planning: 'var(--accent2)', execution: 'var(--accent)', synthesis: 'var(--gold)' };
  const tl = '<div class="panel"><b>Timeline</b> <small class="status">Each attempt to scale; agent phases inside. Red border: a failed attempt.</small>' + aa.map(a => `<div style="display:flex;gap:10px;align-items:center"><small style="width:80px">attempt ${a.attempt}</small><div class="timeline" style="width:${(100 * a.seconds / T).toFixed(1)}%;${a.outcome !== 'success' ? 'border-color:var(--bad)' : ''}">${(a.phases?.length ? a.phases : [{ phase: a.outcome, s: a.seconds }]).map(p => `<i style="width:${(100 * p.s / a.seconds).toFixed(2)}%;background:${PC[p.phase] || (a.outcome === 'success' ? 'var(--good)' : 'var(--bad)')}" title="${esc(p.phase)} ${fmt(p.s, 2)} s${p.pkg_J ? ', ' + fmt(p.pkg_J) + ' J' : ''}"></i>`).join('')}</div><small>${fmt(a.seconds, 1)} s · ${esc(a.outcome)}${a.reason ? ' (' + esc(a.reason) + ')' : ''}</small></div>`).join('') + '</div>';
  $('det').innerHTML = tl + '<h2>Attempts</h2>' + table(['Attempt', 'Run', 'Outcome', 'Cause', 's', 'Chip J', 'Board J', 'GPU J', 'DCGM J', 'CPU J', 'CPU_P J', 'CPU_E J', 'Idle J'], aa.map(a => [a.attempt, a.run, esc(a.outcome), esc(a.reason || '—'), fmt(a.seconds, 2), ...a.energy.map(v => fmt(v, 1)), ...(a.cp || []).map(v => fmt(v, 1)), fmt(a.idle, 1)])) +
    '<h2>The ten rails</h2>' + table(['Rail', ...aa.map(a => `Attempt ${a.attempt} J`), ...aa.map(a => `Samples ${a.attempt}`)], RAILS.map(r => [{ h: `<b>${r.toUpperCase()}</b>`, v: r, left: true }, ...aa.map(a => fmt(a.rails?.[r]?.[0], 1)), ...aa.map(a => fmt(a.rails?.[r]?.[1]))])) +
    '<h2>Checks between readings</h2>' + table(['Attempt', 'SOC_PKG vs package', 'Rail sum vs SOC_PKG', 'CPU_GPU vs counters', 'GPU rail vs counter', 'DCGM vs GPU counter', 'SYS_TOTAL − DC_INPUT'], aa.map(a => [a.attempt, ...['soc_pkg_vs_package_pct', 'rail_sum_vs_soc_pkg_pct', 'cpu_gpu_rail_vs_counters_pct', 'gpu_rail_vs_counter_pct', 'dcgm_vs_gpu_counter_pct'].map(k => signed(a.check?.[k], 2) + '%'), fmt(a.check?.sys_total_minus_dc_input_W, 2) + ' W'])) +
    (aa.some(a => a.phases?.length) ? '<h2>Agent phases</h2>' + table(['Attempt', 'Phase', 's', 'Chip J', 'GPU J', 'CPU_P J', 'CPU_E J', 'Chip W'], aa.flatMap(a => (a.phases || []).map(p => [a.attempt, esc(p.phase), fmt(p.s, 2), fmt(p.pkg_J, 1), fmt(p.gpu_J, 1), fmt(p.cpup_J, 1), fmt(p.cpue_J, 2), fmt(p.pkg_J / p.s, 1)]))) : '') +
    ([1645, 882].includes(g.id) ? `<p><a href="#trace/${g.id}">Open the sample trace of this goal →</a></p>` : '') +
    `<div class="note">Reproduce this page with SQL: <code>SELECT * FROM attempts WHERE goal_id = ${g.id}</code> in <a href="#learn">Analysis</a>.</div>`;
  sortable($('det'));
}

// ---------- Trace (sample level, for the example goals)
async function trace(arg) {
  const id = +(arg || 1645);
  view().innerHTML = head('Trace', `Goal ${id}, sample by sample`, 'Power over time from the raw samples, with each attempt marked. The release carries raw samples for the example goals; full raw samples for every goal ship as a separate download.') +
    `<div class="chips">${[1645, 882].map(x => `<a href="#trace/${x}"><button${x === id ? ' class="on"' : ''}>Goal ${x}</button></a>`).join('')}</div><div id="out"><p class="status">Loading…</p></div>`;
  const tr = await json(`data/trace_${id}.json`, true);
  await loadDetails();
  const aa = attemptsOf(id) || [];
  if (!tr) {
    $('out').innerHTML = `<div class="note">The sample trace for goal ${id} is not in this build yet. It is produced by <code>scripts/build_site_data.py</code> from the release inputs. Meanwhile, here is the goal's attempt and phase timeline.</div><p><a href="#goal/${id}">Open goal ${id} →</a></p>`;
    return;
  }
  const series = tr.series || [];
  const col = { chip: 'var(--chip)', package: 'var(--chip)', gpu: 'var(--gpu)', cpu: 'var(--cpu)', cpu_p: 'var(--cpu)', cpu_e: 'var(--accent2)', board: 'var(--board)', dc_input: 'var(--board)', dcgm: 'var(--dcgm)' };
  const lines = series.map(s => ({ points: s.points, color: col[s.name.toLowerCase()] || 'var(--sub)', width: 1.3 }));
  const allPts = series.flatMap(s => s.points);
  const ymax = Math.max(...allPts.map(p => p[1])), xs = allPts.map(p => p[0]);
  const marks = (tr.windows || []).flatMap(w => [{ points: [[w.start, 0], [w.start, ymax]], color: w.outcome === 'success' ? 'var(--good)' : 'var(--bad)', dash: '4 3' }]);
  $('out').innerHTML = `<div class="panel chart"><b>Power over time</b>${scatter({ points: [], lines: [...marks, ...lines], xlim: [Math.min(...xs), Math.max(...xs)], ylim: [0, ymax], xlabel: 'time since the first attempt started (s)', ylabel: 'power (W)', height: 340, aria: 'power over time' })}<div class="legend">${series.map(s => `<span><i style="background:${col[s.name.toLowerCase()] || 'var(--sub)'}"></i>${esc(s.name)}</span>`).join('')}<span>dashed: attempt starts (green success, red failure)</span></div></div>` +
    table(['Attempt', 'Outcome', 's', 'Chip J', 'Board J'], aa.map(a => [a.attempt, esc(a.outcome), fmt(a.seconds, 1), fmt(a.energy[0]), fmt(a.energy[1])]));
}

// ---------- Readings
async function readings() {
  const rows = [
    ['Package', 'counter', 'Running total of chip energy kept by firmware; read at the start and end of the task', 'Chip energy: the headline number', 'SOC_PKG rail'],
    ['GPU', 'counter', 'Firmware estimate of GPU energy', 'GPU work; varies most between configurations', 'GPU rail, DCGM'],
    ['CPU_P', 'counter', 'Energy of the ten performance cores', 'CPU cost; where a CPU change happened', 'CPU_P rail'],
    ['CPU_E', 'counter', 'Energy of the ten efficiency cores; small but never zero', 'Efficiency core energy', 'CPU_E rail (reads far lower)'],
    ['DCGM GPU', 'driver', 'GPU energy reported by the NVIDIA driver', 'Matching labs that use NVIDIA tools; reads about 80% of the GPU counter', 'GPU counter'],
    ['DC_INPUT', 'rail', 'Power at the internal DC input of the board', 'Board energy', 'SYS_TOTAL (overlaps)'],
    ['SYS_TOTAL', 'rail', 'A second board reading, about 0.5 W above DC_INPUT', 'Cross check of board energy; never add to DC_INPUT', 'DC_INPUT'],
    ['SOC_PKG', 'rail', 'Sampled view of the chip package', 'Checking the package counter; finding faulty records', 'Package counter (overlaps)'],
    ['CPU_GPU', 'rail', 'CPU and GPU together', 'Checking the CPU and GPU split', 'CPU + GPU counters'],
    ['GPU', 'rail', 'GPU power over time', 'GPU power inside a goal; matches the counter', 'GPU counter (overlaps)'],
    ['CPU_P', 'rail', 'Performance core power over time', 'Spotting a session whose CPU power drifts', 'CPU_P counter (overlaps)'],
    ['CPU_E', 'rail', 'Efficiency core power; near zero while its counter is not', 'Not suited to cluster energy', 'CPU_E counter'],
    ['VCORE', 'rail', 'Follows the rest of the chip, not the CPU (despite its name)', 'With PREREG, a check on the rest of the chip', 'rest of chip'],
    ['PREREG', 'rail', 'Also follows the rest of the chip', 'As above', 'rest of chip'],
    ['DLA', 'rail', 'Deep learning accelerator; stays at idle during LLM serving', 'Energy of work compiled to run on the DLA', 'its idle level']];
  view().innerHTML = head('Readings', 'The fifteen readings, and which to trust', 'Four firmware counters, the DCGM driver reading and ten power rails. A counter is a running energy total read at the start and end of the task; a rail is the power of one supply line, sampled about ten times a second. Choose by the hardware whose energy you want to report.') +
    table(['Reading', 'Kind', 'What it measured', 'Use it for', 'Checked by'], rows.map(r => [{ h: `<b>${r[0]}</b>`, v: r[0], left: true }, esc(r[1]), { h: esc(r[2]), v: r[2], left: true }, { h: esc(r[3]), v: r[3], left: true }, { h: esc(r[4]), v: r[4], left: true }])) +
    `<div class="note">Rest of chip = package − GPU − both CPU counters. Readings that overlap measure the same energy and must never be added. The relationships describe the tested GN100; the rail locations are not publicly documented.</div>
    <h2>The readings map</h2><div class="panel chart">${readingsMap()}</div><h2>Live from every attempt</h2><div id="live"><p class="status">Loading attempt details…</p></div>`;
  await loadDetails();
  const att = S.campaign.flatMap(g => (attemptsOf(g.id) || []).map(a => ({ g, a }))).filter(x => x.a.seconds > 4);
  const W = (x, v) => v / x.a.seconds;
  const chip = att.map(x => W(x, x.a.energy[0])), board = att.map(x => W(x, x.a.energy[1]));
  const bf = fit(chip, board);
  const gpuC = att.map(x => W(x, x.a.energy[2])), gpuR = att.map(x => W(x, x.a.rails?.gpu?.[0])), dcgm = att.map(x => W(x, x.a.energy[3]));
  const rest = att.map(x => W(x, x.a.energy[0] - x.a.energy[2] - x.a.energy[4])), vcore = att.map(x => W(x, x.a.rails?.vcore?.[0])), prereg = att.map(x => W(x, x.a.rails?.prereg?.[0]));
  const vf = fit(rest, vcore), pf = fit(rest, prereg), dr = median(att.map(x => x.a.energy[3] / x.a.energy[2]));
  const sp = (xs, ys, color, shape, i0) => xs.map((x, i) => ({ x, y: ys[i], color, shape, r: 2.2, opacity: .45, title: `goal ${att[i].g.id}`, href: '#goal/' + att[i].g.id }));
  const xr = [Math.min(...chip), Math.max(...chip)];
  $('live').innerHTML = `<p class="status">${fmt(att.length)} kept campaign attempts longer than 4 s; power is task energy divided by task time.</p><div class="grid2">
    <div class="panel chart"><b>A · Board against chip</b><br><small class="status">board ≈ ${fmt(bf.k, 2)} × chip + ${fmt(bf.c, 0)} W (R² ${fmt(bf.r2, 2)}), fitted on this machine for chip power ${fmt(quantile(chip, .05), 0)} to ${fmt(quantile(chip, .95), 0)} W</small>${scatter({ points: sp(chip, board, 'var(--sub)', 'circle'), lines: [{ points: xr.map(x => [x, bf.k * x + bf.c]), color: 'var(--agent)', width: 2 }], xlabel: 'chip power (W)', ylabel: 'board power (W)', height: 260 })}</div>
    <div class="panel chart"><b>B · Three GPU readings</b><br><small class="status">GPU rail on the dashed equal line; DCGM a steady share lower (median ${fmt(100 * dr, 1)}%)</small>${scatter({ points: [...sp(gpuC, gpuR, 'var(--single)', 'circle'), ...sp(gpuC, dcgm, 'var(--agent)', 'tri')], lines: [{ points: [[Math.min(...gpuC), Math.min(...gpuC)], [Math.max(...gpuC), Math.max(...gpuC)]], color: 'var(--sub)', dash: '4 4' }], xlabel: 'GPU counter (W)', ylabel: 'GPU rail or DCGM (W)', height: 260 })}<div class="legend"><span><i style="background:var(--single)"></i>GPU rail</span><span><i style="background:var(--agent)"></i>DCGM</span></div></div>
    <div class="panel chart"><b>C · Two rails against the rest of the chip</b><br><small class="status">VCORE R² ${fmt(vf.r2, 2)}, PREREG R² ${fmt(pf.r2, 2)}: an association, not a wiring map</small>${scatter({ points: [...sp(rest, vcore, 'var(--cpu)', 'circle'), ...sp(rest, prereg, 'var(--gpu)', 'tri')], xlabel: 'rest of chip (W)', ylabel: 'rail power (W)', height: 260 })}<div class="legend"><span><i style="background:var(--cpu)"></i>VCORE</span><span><i style="background:var(--gpu)"></i>PREREG</span></div></div>
    <div class="panel chart"><b>D · CPU rails against their counters</b><br><small class="status">log scales: the CPU_E rail reads far below its counter</small>${scatter({ points: [...att.map((x, i) => ({ x: W(x, x.a.cp?.[0]), y: W(x, x.a.rails?.cpu_p?.[0]), color: 'var(--single)', r: 2.2, opacity: .45 })), ...att.map((x, i) => ({ x: W(x, x.a.cp?.[1]), y: Math.max(1e-3, W(x, x.a.rails?.cpu_e?.[0])), color: 'var(--agent)', shape: 'tri', r: 2.2, opacity: .45 }))], xlog: true, ylog: true, xlabel: 'CPU counter (W)', ylabel: 'CPU rail (W)', height: 260 })}<div class="legend"><span><i style="background:var(--single)"></i>CPU_P</span><span><i style="background:var(--agent)"></i>CPU_E</span></div></div></div>`;
}
function readingsMap() {
  const box = (x, y, w, t, c) => `<g><rect x="${x}" y="${y}" width="${w}" height="34" rx="9" fill="var(--surface2)" stroke="${c}" stroke-width="1.6"/><text x="${x + w / 2}" y="${y + 22}" text-anchor="middle" style="fill:var(--ink);font-weight:700;font-size:13px">${t}</text></g>`;
  const ln = (x1, y1, x2, y2, label, dash) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="var(--line)" stroke-width="2"${dash ? ' stroke-dasharray="4 4"' : ''}/>` + (label ? `<text x="${(x1 + x2) / 2 + 6}" y="${(y1 + y2) / 2 - 4}" style="fill:var(--accent);font-size:11.5px">${label}</text>` : '');
  return `<svg viewBox="0 0 900 430" role="img" aria-label="How the fifteen readings relate">
  ${ln(150, 37, 690, 37, '+0.5 W')}${ln(110, 54, 110, 115, '≈1.15 × chip + 24 W', true)}${ln(170, 132, 690, 132, '0.07% at ≥16 s')}
  ${ln(750, 149, 750, 185)}${ln(110, 185, 750, 185)}${ln(110, 185, 110, 205)}${ln(430, 185, 430, 205)}${ln(750, 185, 750, 205)}
  ${ln(110, 239, 110, 280, '−0.27% vs counters')}${ln(110, 280, 750, 280)}${ln(110, 280, 110, 300)}${ln(430, 280, 430, 300)}${ln(750, 280, 750, 300)}
  ${ln(110, 334, 110, 370, '−0.44%')}${ln(430, 334, 430, 370, 'rails lower at low load')}${ln(750, 334, 750, 370)}
  ${box(20, 20, 180, 'DC_INPUT (board)', 'var(--board)')}${box(660, 20, 180, 'SYS_TOTAL', 'var(--board)')}
  ${box(20, 115, 180, 'Package counter', 'var(--chip)')}${box(660, 115, 180, 'SOC_PKG rail', 'var(--chip)')}
  ${box(20, 205, 180, 'CPU_GPU rail', 'var(--chip)')}${box(340, 205, 180, 'VCORE rail', 'var(--rest)')}${box(660, 205, 180, 'PREREG rail', 'var(--rest)')}
  <text x="450" y="200" text-anchor="middle" style="fill:var(--accent);font-size:11.5px">three rails sum 1.8% above SOC_PKG</text>
  ${box(20, 300, 180, 'GPU counter', 'var(--gpu)')}${box(340, 300, 180, 'CPU_P counter', 'var(--cpu)')}${box(660, 300, 180, 'CPU_E counter', 'var(--cpu)')}
  ${box(20, 370, 180, 'GPU rail · DCGM', 'var(--gpu)')}${box(340, 370, 180, 'CPU_P rail', 'var(--cpu)')}${box(660, 370, 180, 'CPU_E rail', 'var(--cpu)')}
  <text x="450" y="424" text-anchor="middle" style="font-size:11px">DCGM ≈ 78 to 80% of the GPU counter · VCORE and PREREG follow the rest of chip · DLA stays at idle · solid: compared readings, dashed: fitted relation</text></svg>`;
}

// ---------- Trust
async function trust() {
  view().innerHTML = head('Trust', 'When can a reading be trusted?', 'The SOC_PKG rail and the package counter measure the same chip in two ways. How far apart they are tells you how well a task window is resolved, and exposes faulty records.') + '<div id="out"><p class="status">Loading…</p></div>';
  const rows = await loadTrust();
  const B = trustBands(rows), bad = rows.filter(r => r[4]);
  const pts = rows.filter(r => r[2] > 0 && r[3] != null).map(([id, run, s, d, f]) => ({ x: s, y: Math.max(1e-4, Math.abs(d)), color: f ? 'var(--bad)' : 'var(--accent)', shape: f ? 'x' : 'circle', r: f ? 4.5 : 2, opacity: f ? 1 : .4, title: `goal ${id}, run ${run}: ${fmt(s, 2)} s, ${fmt(d, 3)}%${f ? ' · ' + f : ''}`, href: '#goal/' + id }));
  $('out').innerHTML = cards(B.filter((_, i) => [0, 2, 4, 6].includes(i)).map(b => ['median difference, ' + b.label, fmt(b.med, b.med < 0.1 ? 3 : 2) + '%', fmt(b.n) + ' attempts'])) +
    `<div class="grid2"><div class="panel chart"><b>A · Every attempt</b><br><small class="status">crosses: faulty records (left out). Exact zeros sit at the bottom.</small>${scatter({ points: pts, xlog: true, ylog: true, xlabel: 'task duration (s)', ylabel: 'SOC_PKG vs package (%)', height: 300 })}</div>
    <div class="panel chart"><b>B · Median and middle 90% by duration</b>${bands({ rows: B.map(b => ({ label: b.label, lo: b.q05, mid: b.med, hi: b.q95, n: b.n })), ylabel: 'difference (%)', height: 300 })}</div></div>
    <div class="note"><b>What this means.</b> On attempts shorter than half a second, one rail sample crossing the window edge carries a large share of the energy, so single readings disagree by several percent. Beyond 16 seconds they agree to better than a tenth of a percent. Across a whole leaderboard row, the two give the same energy per successful goal to within a few hundredths of a percent, so short attempts do not move the published numbers.</div>
    <h2>Faulty records</h2><p>Two kinds, both found by comparing readings, not by a length cutoff: rail records with several times more samples than their length allows, and rails that stopped reporting for more than 5 s. Their goals are left out of every result.</p>` +
    table(['Goal', 'Run', 'Task s', 'Difference %', 'Reason'], bad.map(r => [{ h: `<a href="#goal/${r[0]}">${r[0]}</a>`, v: r[0] }, r[1], fmt(r[2], 2), { h: fmt(r[3], 1), v: r[3] }, `<span class="tag bad">${esc(r[4])}</span>`])) +
    `<h2>The flagged session</h2><p>In the first vLLM session of Mistral 7B (30 November to 1 December), CPU_P rail power rose from about 8.7 W to 13.2 W while the model stayed the same, and the agent process's memory grew to 28 GB. The meters were working; the machine changed. Its goals carry the ⚑ CPU drift flag. Compare engines against it with care: <a href="#compare/engine">see what each reading says</a>.</p>`;
  sortable($('out'));
}

// ---------- Guide
function guide() {
  view().innerHTML = head('Guide', 'How to read GB10Bench', 'Everything you need to understand and reuse the numbers, in plain words.') + `<div class="lessons"><div class="panel toc"><b>Contents</b>${['goal', 'measures', 'readings', 'fair', 'flags', 'reproduce', 'limits', 'glossary', 'cite'].map(k => `<a href="#guide" data-j="${k}">${{ goal: 'The goal is the unit', measures: 'EpG, EpCG, EpSG', readings: 'Choosing a reading', fair: 'Fair comparisons', flags: 'Flags and exclusions', reproduce: 'Reproduce a number', limits: 'Limits', glossary: 'Glossary', cite: 'How to cite' }[k]}</a>`).join('')}</div><div>
  <section id="g-goal" class="panel"><h2>The goal is the unit</h2><p>A <b>goal</b> is one task given to one configuration. A goal can take several <b>attempts</b>: in the timeout experiment, the first one, two or three attempts were stopped on purpose. The energy of a goal is the energy of all its attempts, so failures are never free. Goal 1645 is the worked example: two timeouts, then a correct answer. Its successful attempt alone used about a third of the energy the goal really cost.</p></section>
  <section id="g-measures" class="panel"><h2>Three measures</h2><ol><li><b>EpG</b>, energy per submitted goal: what a configuration spends, on average, when you give it a task.</li><li><b>EpCG</b>, energy per completed goal: what it spends for each goal that finishes, right or wrong.</li><li><b>EpSG</b>, energy per successful goal: what it spends for each answer verified as correct, charging every failed attempt and every wrong answer to the correct ones. EpSG uses only goals with a fixed success rule.</li></ol><p>These measures come from earlier work on goal level energy accounting (arXiv:2605.22883). Every table shows the four counts beside them: submitted, completed, judged and correct.</p></section>
  <section id="g-readings" class="panel"><h2>Choosing a reading</h2><ol><li>To report what the whole chip used: the <b>package counter</b> (the default).</li><li>To report what the board drew: <b>DC_INPUT</b>. Never add SYS_TOTAL to it; they overlap.</li><li>To compare GPU work, or match a lab that uses NVIDIA tools: the <b>GPU counter</b> or <b>DCGM</b>, knowing DCGM reads about a fifth lower.</li><li>To see a CPU side change: the <b>CPU counters</b>; the CPU_P rail shows it over time.</li><li>For tasks shorter than a second: report the agreement between readings, not a single corrected value (<a href="#trust">Trust</a>).</li></ol></section>
  <section id="g-fair" class="panel"><h2>Fair comparisons</h2><p>Two rows are compared only on the tasks both ran. Each task counts once (the mean over its repeated goals), because some configurations ran some tasks several times. Change one thing at a time: precision, workflow, engine or model, keeping the machine, tasks and success rules fixed. Look at the success rate next to the energy; a cheaper configuration that answers fewer tasks correctly may not be cheaper per correct answer.</p></section>
  <section id="g-flags" class="panel"><h2>Flags and exclusions</h2><ol><li><b>Excluded goals</b> (left out of every result, kept in the data with their reason): excess rail samples (10 attempts), a rail gap over 5 s (6), a model server that could not be reached (2), and llama.cpp runs before the fix (shown later).</li><li><b>⚑ CPU drift</b>: the first vLLM Mistral 7B session, whose CPU power rose. Kept and flagged.</li><li><b>⚑ Tool fault</b>: seven tasks whose agents ran without the tools they need (no attempt made a tool call). Kept, flagged, and counted as attempted.</li></ol></section>
  <section id="g-reproduce" class="panel"><h2>Reproduce a number</h2><p>Every number on this site is computed in your browser from the released files. The <a href="#verify">Verify</a> page recomputes them and checks the data; the <a href="#learn">SQL lessons</a> rebuild them with queries you can edit. Lesson by lesson, you can go from a leaderboard row down to the attempts and readings behind it.</p></section>
  <section id="g-limits" class="panel"><h2>Limits</h2><ol><li>One machine: one Acer Veriton GN100. Other GB10 owners can repeat the checks.</li><li>No external meter: readings are checked against one another, not against ground truth.</li><li>The rail locations are not publicly documented: agreement shows how readings behaved, not what each rail supplies.</li><li>One request at a time: batching, concurrent requests and training may split energy differently.</li><li>Engine comparisons depend on the session; the later rerun had too few judged shared tasks to settle a saving.</li></ol></section>
  <section id="g-glossary" class="panel"><h2>Glossary</h2><ol><li><b>Counter</b>: a running energy total kept by the chip firmware.</li><li><b>Rail</b>: the power of one supply line, sampled about ten times a second.</li><li><b>DCGM</b>: NVIDIA's data center GPU manager; its energy field is what many tools report.</li><li><b>Task window</b>: the time from the start to the end of one attempt's work.</li><li><b>Idle</b>: the machine's power at rest, measured before each batch; results here use gross energy.</li><li><b>Rest of chip</b>: package minus GPU minus both CPU counters.</li><li><b>Single call</b>: one model request answers the task. <b>Agent</b>: the model plans, uses tools and writes a final answer over several calls.</li><li><b>bf16, FP8, MXFP4</b>: number formats of the model weights; smaller formats move less data.</li></ol></section>
  <section id="g-cite" class="panel"><h2>How to cite</h2><p>The paper describing GB10Bench is under double blind review; a full citation will appear here after the review. Until then please cite this site and its release version (footer).</p></section></div></div>`;
  view().querySelectorAll('[data-j]').forEach(a => a.onclick = e => { e.preventDefault(); document.getElementById('g-' + a.dataset.j).scrollIntoView({ behavior: 'smooth' }); });
}

// ---------- Data
async function data() {
  const man = await json('data/manifest.json', true);
  const files = [['goals.json', 'one row per goal (compact, with keys)'], ['details.json', 'attempts of every goal: readings, rails, checks, phases'], ['trust.json', 'agreement per attempt'], ['tables/goals.csv', 'SQL table goals'], ['tables/attempts.csv', 'SQL table attempts'], ['tables/rails.csv', 'SQL table rails (ten per attempt)'], ['tables/checks.csv', 'SQL table checks'], ['tables/phases.csv', 'SQL table phases'], ['tables/trust.csv', 'SQL table trust'], ['lessons.json', 'the 50 SQL lessons']];
  view().innerHTML = head('Data', 'Download everything', 'The data behind this site, in the form the site uses. The full database (SQLite and Parquet, with raw samples) is published as a versioned dataset.') +
    table(['File', 'What it holds', 'Download'], files.map(([f, d]) => [{ h: `<code>${f}</code>`, v: f, left: true }, { h: esc(d), v: d, left: true }, `<a href="data/${f}" download>download</a>`])) +
    `<h2>Data model</h2><div class="grid2"><div class="panel"><h3>goals</h3><p>id, model, engine, workflow, task, category, experiment, completed, correct (1, 0 or empty), exclusion, flag, chip_j, board_j, gpu_j, dcgm_j, cpu_j, seconds, tokens</p></div><div class="panel"><h3>attempts</h3><p>goal_id, attempt, run_id, outcome, failure, seconds, chip_j, board_j, gpu_j, dcgm_j, cpu_j, cpu_p_j, cpu_e_j, idle_j</p></div><div class="panel"><h3>rails</h3><p>goal_id, attempt, run_id, rail, energy_j, samples</p></div><div class="panel"><h3>checks</h3><p>goal_id, attempt, run_id, soc_pkg_vs_package_pct, rail_sum_vs_soc_pkg_pct, cpu_gpu_rail_vs_counters_pct, gpu_rail_vs_counter_pct, dcgm_vs_gpu_counter_pct, sys_total_minus_dc_input_w</p></div><div class="panel"><h3>phases</h3><p>goal_id, attempt, run_id, phase, seconds, chip_j, gpu_j, cpu_p_j, cpu_e_j</p></div><div class="panel"><h3>trust</h3><p>goal_id, run_id, seconds, diff_pct, flag</p></div></div>
    <h2>Provenance</h2><div class="panel"><p>Input archive SHA-256: <code>${esc(S.meta.source)}</code> · data version ${esc(S.meta.version)}</p>${man ? `<p>Release ${esc(man.release)} built ${esc(man.built_utc)}. File hashes are listed in <a href="data/manifest.json">manifest.json</a> and checked on the <a href="#verify">Verify</a> page.</p>` : '<p>manifest.json is added by the release build.</p>'}<p>Task prompts, tools and success rules are published in the suite (<code>data/suite/</code>). Not included: model answers, tool payloads, paths, host names and author names.</p></div>`;
  sortable();
}

// ---------- router
const ROUTES = { home, leaderboard, goalenergy: goalEnergyView, row: a => rowView(decodeURIComponent(a)), compare, tasks, agents, goals, goal, trace, readings, trust, verify: () => runVerification(view(), { head, table, cards, sortable }), learn: () => learnView(view(), { head, table, sortable }), guide, data };
async function route() {
  const [p, ...rest] = (location.hash.slice(1) || 'home').split('/');
  const arg = rest.join('/');
  document.querySelectorAll('nav a').forEach(a => a.toggleAttribute('aria-current', a.hash === '#' + (p === 'row' ? 'leaderboard' : p === 'goal' ? 'goals' : p)));
  try { await (ROUTES[p] || home)(arg); } catch (e) { console.error(e); view().innerHTML = head('Error', 'Something went wrong', esc(e.message)); }
  scrollTo({ top: 0 });
}
function themeButton() { const light = document.documentElement.classList.contains('light'); $('theme').textContent = light ? '☀ Sky' : '☾ Space'; }
$('theme').onclick = () => { const light = document.documentElement.classList.toggle('light'); try { localStorage.theme = light ? 'light' : 'dark'; } catch (e) { } themeButton(); };
themeButton();
loadCore().then(async () => { const man = await json('data/manifest.json', true); if (man?.release) $('ver').textContent = man.release; const sv = await json('data/suite/version.json', true); if (sv) $('ver').textContent += ` · suite ${sv.suite} (${sv.fingerprint})`; addEventListener('hashchange', route); route(); })
  .catch(e => { view().innerHTML = `<h1>Could not load the data</h1><p>${esc(e.message)}. If you opened the file directly, serve the folder instead: <code>python -m http.server</code> in <code>site/</code>.</p>`; });


// ---------- Paper leaderboard (Table V of the paper, from leaderboard_paper.json)
const PREAD = { Chip: 'Package counter (chip)', Board: 'Board input (DC_INPUT)', GPU: 'Firmware GPU counter', DCGM: 'DCGM', CPU: 'CPU counters' };
let PAPER = null;
async function paperData() {
  if (!PAPER) { const r = await fetch('data/leaderboard_paper.json'); if (!r.ok) throw new Error('leaderboard_paper.json missing'); PAPER = await r.json(); }
  return PAPER;
}
function pLead(rows, wf, k) { const v = rows.map(r => r[wf][k]).filter(x => x > 0).sort((a, b) => a - b); return 100 * (1 - v[0] / v[1]); }
function pOrder(rows, wf, k) { return rows.slice().sort((a, b) => a[wf][k] - b[wf][k]).map(r => r.cfg).join('|'); }
function pSame(rows, wf) { const o = ['GPU', 'DCGM', 'Chip', 'Board'].map(k => pOrder(rows, wf, k)); return o.every(x => x === o[0]); }
async function paperFinding() {
  const el = document.getElementById('pfind'); if (!el) return;
  try {
    const P = await paperData(), same = pSame(P.rows, 'linear') && pSame(P.rows, 'agentic');
    el.innerHTML = `<div class="eyebrow">Which reading</div><div class="big grad">${same ? 'Same order' : 'Different order'}, different gaps</div><p>The GPU counter, DCGM, the package counter and the board rank all ${P.rows.length} configurations ${same ? 'in the same order' : 'differently'} in each workflow. Yet the best agent leads the runner-up by ${fmt(pLead(P.rows, 'agentic', 'GPU'), 1)}% on the GPU counter and ${fmt(pLead(P.rows, 'agentic', 'Board'), 1)}% at the board.</p><a href="#leaderboard">See the leaderboard →</a>`;
  } catch (e) { el.innerHTML = '<p class="status">Paper leaderboard not available.</p>'; }
}
async function paperBoard() {
  const el = document.getElementById('paperlb'); if (!el) return;
  let P; try { P = await paperData(); } catch (e) { el.innerHTML = '<p class="status">Paper leaderboard not available.</p>'; return; }
  el.innerHTML = `<h2>Paper leaderboard</h2><div class="controls"><label>Energy reading<select id="pm">${Object.entries(PREAD).map(([k, v]) => `<option value="${k}"${k === 'Chip' ? ' selected' : ''}>${esc(v)}</option>`).join('')}</select></label></div><div id="pout"></div>`;
  const draw = () => {
    const k = document.getElementById('pm').value, R = P.rows;
    const best = wf => Math.min(...R.map(r => r[wf][k]));
    const rank = (wf, v) => 1 + R.filter(r => r[wf][k] < v).length;
    const pair = (r, f, d = 0, bold = false) => ['linear', 'agentic'].map(wf => {
      const v = f(r[wf]), b = bold && v === best(wf);
      return `<span class="${wf === 'agentic' ? 'agent' : 'single'}">${b ? '<b>' : ''}${fmt(v, d)}${b ? '</b>' : ''}</span>`;
    }).join(' / ');
    const same = pSame(R, 'linear') && pSame(R, 'agentic');
    const head = ['Configuration', 'Submitted', 'Completed', 'Judged', 'Correct', 'EpG chip (J)', 'EpCG chip (J)', `EpSG (J), ${PREAD[k]}`, 'Rank', 'Board EpSG (J)', 'J / output token', 'Tokens / success', 'Agent / single EpSG'];
    document.getElementById('pout').innerHTML =
      cards([['Shared tasks', P.tasks, 'run by every configuration in both workflows'], ['Judged tasks', P.judged, 'enter EpSG'],
        ['Same order at every reading', same ? 'yes' : 'no', 'GPU counter, DCGM, chip, board'],
        ['Lead of the best single call', fmt(pLead(R, 'linear', k), 1) + '%', 'over the runner-up, this reading'],
        ['Lead of the best agent', fmt(pLead(R, 'agentic', k), 1) + '%', 'over the runner-up, this reading']]) +
      table(head, R.map(r => [{ h: esc(r.cfg) + (r.flagged ? ' <span class="tag warn" title="flagged session: CPU power rose">⚑</span>' : ''), v: r.cfg, left: true },
        { h: pair(r, x => x.submitted), v: r.linear.submitted }, { h: pair(r, x => x.completed), v: r.linear.completed },
        { h: pair(r, x => x.judged), v: r.linear.judged }, { h: pair(r, x => x.correct), v: r.linear.correct },
        { h: pair(r, x => x.EpG), v: r.linear.EpG }, { h: pair(r, x => x.EpCG), v: r.linear.EpCG },
        { h: pair(r, x => x[k], 0, true), v: r.linear[k] }, { h: `${rank('linear', r.linear[k])} / ${rank('agentic', r.agentic[k])}`, v: rank('linear', r.linear[k]) },
        { h: pair(r, x => x.Board, 0, true), v: r.linear.Board }, { h: pair(r, x => x.Jtok, 2), v: r.linear.Jtok },
        { h: pair(r, x => x.tps, 0), v: r.linear.tps }, { h: fmt(r.agentic[k] / r.linear[k], 2) + '×', v: r.agentic[k] / r.linear[k] }])) +
      `<div class="legend"><span><i style="background:var(--single)"></i>single call</span><span><i style="background:var(--agent)"></i>agent</span></div>
      <div class="note"><b>This is Table V of the paper.</b> Each cell gives single call / agent. Counts include repeated submissions; scores weight each of the ${P.tasks} shared tasks equally, and EpSG uses the ${P.judged} judged tasks. Bold marks the lowest EpSG in each workflow. J per output token times tokens per success gives the chip EpSG. ⚑ marks the first vLLM Mistral 7B session, whose CPU power rose. Switching the reading changes every energy column except EpG, EpCG and board EpSG, which stay on their own readings.</div>`;
    sortable(document.getElementById('pout'));
  };
  document.getElementById('pm').oninput = draw; draw();
}


// ---------- Goal energy tab (GoalMeter task_energy_v1: the same numbers as each goal's report)
let GOALE = null;
async function goalData() {
  if (!GOALE) { const r = await fetch('data/goal_energy.json'); if (!r.ok) throw new Error('goal_energy.json missing'); GOALE = await r.json(); }
  return GOALE;
}
const GV = {
  task: { label: 'Gross energy', note: 'Everything the SoC package drew over the task window (the GoalMeter task energy standard); board is DC input; DCGM is a second view of the GPU and is never added.',
    cols: [['Package gross (J)', g => g.package.gross], ['Board gross (J)', g => g.wall.gross], ['DCGM GPU (J)', g => g.dcgm]],
    cards: [['Package gross', g => g.package.gross], ['Board gross', g => g.wall.gross]] },
  dynamic: { label: 'Dynamic', note: 'Dynamic is gross minus the idle energy measured for the same time. A part can be negative on a short attempt, when the idle estimate exceeds what the part drew.',
    cols: [['Package idle (J)', g => g.package.idle], ['Package dynamic (J)', g => g.package.dynamic], ['Board dynamic (J)', g => g.wall.dynamic]],
    cards: [['Package dynamic', g => g.package.dynamic], ['Board dynamic', g => g.wall.dynamic]] },
  goal: { label: 'Attributed to the goal', note: "The agent's CPU energy is its share of busy CPU time times the dynamic CPU energy; the GPU's dynamic energy belongs to the model server, the only compute process on the GPU.",
    cols: [['Agent CPU (J)', g => g.agent], ['Model server GPU (J)', g => g.server], ['Goal total (J)', g => g.agent + g.server]],
    cards: [['Agent CPU', g => g.agent], ['Model server GPU', g => g.server]] },
};
async function goalEnergyView() {
  view().innerHTML = head('Goal energy', 'What each goal cost, in the terms of its report', 'Every value sums all attempts of a goal and matches its GoalMeter report. Choose a configuration, a workflow and a view.') + '<div id="gE"><p class="status">Loading…</p></div>';
  let D; try { D = await goalData(); } catch (e) { $('gE').innerHTML = '<p class="status">Goal energy not available.</p>'; return; }
  const G = D.goals, cfgs = [...new Set(G.map(g => g.cfg))].sort();
  $('gE').innerHTML = `<div class="controls"><label>Configuration<select id="gc">${cfgs.map(c => `<option>${esc(c)}</option>`).join('')}</select></label>
    <label>Workflow<select id="gw"><option value="linear">Single call</option><option value="agentic">Agent</option></select></label>
    <label>View<select id="gv">${Object.entries(GV).map(([k, v]) => `<option value="${k}"${k === 'goal' ? ' selected' : ''}>${esc(v.label)}</option>`).join('')}</select></label>
    <label>Group by<select id="gg"><option value="task">Task</option><option value="category">Category</option></select></label>
    <label>Metric<select id="gm"><option value="epsg" selected>EpSG: per successful goal</option><option value="epcg">EpCG: per completed goal</option><option value="epg">EpG: per submitted goal</option></select></label></div><div id="gout"></div>`;
  const sum = (xs, f) => xs.reduce((a, g) => a + (f(g) ?? 0), 0);
  const draw = () => {
    const c = $('gc').value, w = $('gw').value, V = GV[$('gv').value];
    const S = G.filter(g => g.cfg === c && g.workflow === w), J = S.filter(g => g.judged), ok = J.filter(g => g.correct).length;
    const byCat = $('gg').value === 'category', by = g => byCat ? (g.category || 'uncategorised') : g.task;
    const per = f => ok ? sum(J, f) / ok : null, tasks = [...new Set(S.map(by))].sort();
    const M = $('gm').value, MLABEL = { epg: 'per submitted goal', epcg: 'per completed goal', epsg: 'per successful goal' };
    const metricOf = (X, f) => {
      if (M === 'epg') return X.length ? sum(X, f) / X.length : null;
      if (M === 'epcg') { const c = X.filter(g => g.completed).length; return c ? sum(X, f) / c : null; }
      const j = X.filter(g => g.judged), k = j.filter(g => g.correct).length; return k ? sum(j, f) / k : null; };
    const neg = S.filter(g => g.attempts_negative_dynamic > 0).length;
    $('gout').innerHTML =
      cards([['Goals', S.length, `${tasks.length} ${byCat ? 'categories' : 'tasks'}`], ['Correct / judged', `${ok} / ${J.length}`],
        ...V.cards.map(([l, f]) => [l + ', ' + MLABEL[M], fmt(metricOf(S, f), f === GV.goal.cards[0][1] ? 1 : 0) + ' J', V.label])]) +
      table([byCat ? 'Category' : 'Task', 'Goals', 'Correct / judged', ...V.cols.map(x => x[0]), 'Reports'], tasks.map(t => {
        const T = S.filter(g => by(g) === t), m = f => metricOf(T, f), tj = T.filter(g => g.judged), tc = tj.filter(g => g.correct).length;
        return [{ h: esc(t), v: t, left: true }, T.length, tj.length ? `${tc} / ${tj.length}` : 'no fixed check',
          ...V.cols.map(([, f]) => ({ h: fmt(m(f), f === GV.goal.cols[0][1] ? 1 : 0), v: m(f) })),
          { h: T.slice(0, 3).map(g => `<a href="reports/goal_${g.goal}.html" target="_blank" rel="noopener">${g.goal}</a>`).join(' '), v: T[0].goal }];
      })) +
      `<div class="note"><b>${esc(V.label)}.</b> ${esc(V.note)} Every goal counts all its attempts. EpG divides by submitted goals, EpCG by completed goals, and EpSG by correct answers over judged goals; a dash marks EpSG where a task has no fixed check or no correct answer.${$('gv').value === 'dynamic' ? ` In this configuration and workflow, ${neg} of ${S.length} goals have a negative dynamic part.` : ''} Open a report to see every model call, phase and law checked on that goal.</div>`;
    sortable($('gout'));
  };
  ['gc', 'gw', 'gv', 'gg', 'gm'].forEach(id => $(id).oninput = draw); draw();
}
