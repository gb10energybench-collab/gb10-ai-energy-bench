// Data verification engine: recomputes the published numbers and checks the data for consistency,
// entirely in the reader's browser.
import { S, loadDetails, loadTrust, attemptsOf, json, text, sum, median, quantile, fmt, signed, esc, headlines, trustBands, fit, leaderboardRows } from './core.js';

async function sha256(buf) { const h = await crypto.subtle.digest('SHA-256', buf); return [...new Uint8Array(h)].map(b => b.toString(16).padStart(2, '0')).join(''); }

export async function runVerification(root, ui) {
  root.innerHTML = ui.head('Verify', 'Check every number yourself', 'This engine reloads the released files, recomputes the published results and checks the data for internal consistency, all in your browser. Nothing is sent anywhere. A red line is a finding, not a bug in this page: it says exactly what does not add up.') +
    `<div class="controls"><button class="primary" id="go">Run all checks</button><button id="rep" disabled>Download report</button><span class="status" id="prog"></span></div><div id="sum"></div><div class="panel" id="list"></div>`;
  const list = root.querySelector('#list'), prog = root.querySelector('#prog'), report = [];
  const add = (status, title, detail, value = '') => { report.push({ status, title, detail, value }); list.insertAdjacentHTML('beforeend', `<div class="check"><div class="icon ${status}">${status === 'ok' ? '✔' : status === 'fail' ? '✘' : '●'}</div><div><b>${esc(title)}</b><br><small class="status">${detail}</small></div><div class="${status}"><b>${value}</b></div></div>`); };
  const go = async () => {
    list.innerHTML = ''; report.length = 0; root.querySelector('#go').disabled = true;
    const step = m => { prog.textContent = m; };
    try {
      step('loading files…');
      const [details, trust] = await Promise.all([loadDetails(), loadTrust()]);
      const man = await json('data/manifest.json', true), paper = await json('data/paper_values.json', true);
      const kept = S.goals.filter(g => !g.reason), excl = S.goals.filter(g => g.reason);

      // 1 file integrity
      if (man?.files) {
        let bad = [];
        for (const f of man.files.filter(f => f.path.startsWith('data/') && !f.path.endsWith('manifest.json'))) {
          const r = await fetch(f.path.replace(/^/, '')); if (!r.ok) { bad.push(f.path + ' missing'); continue; }
          const h = await sha256(await r.arrayBuffer()); if (h !== f.sha256) bad.push(f.path);
        }
        add(bad.length ? 'fail' : 'ok', 'File integrity', `SHA-256 of every data file against manifest.json. ${bad.length ? 'Differs: ' + esc(bad.join(', ')) : 'All match.'}`, `${man.files.length - bad.length}/${man.files.length}`);
      } else add('pending', 'File integrity', 'manifest.json not in this build, so file hashes cannot be checked. The release build adds it.', 'skipped');

      // 2 goal = sum of attempts
      step('goals against their attempts…');
      const names = ['chip', 'board', 'gpu', 'dcgm', 'cpu'];
      const mis = { kept: [], excl: [] };
      for (const g of S.goals) {
        const aa = attemptsOf(g.id); if (!aa) continue;
        for (let k = 0; k < 5; k++) { const s = sum(aa.map(a => a.energy[k])), v = g[names[k]], tol = k === 1 ? 0.005 : 0.0005; if (v != null && s && Math.abs(s - v) / Math.abs(v) > tol) { (g.reason ? mis.excl : mis.kept).push(`${g.id} ${names[k]}`); break; } }
      }
      add(mis.kept.length ? 'fail' : 'ok', 'Every kept goal equals the sum of its attempts', `Chip, GPU, DCGM and CPU within 0.05%; board within 0.5%, because the goal's board total is the store's own integration of the DC_INPUT rail while attempts use the overlap rule (the two differ by a median of 0.07%). Checked ${fmt(kept.length)} kept goals.${mis.kept.length ? ' Mismatch: ' + esc(mis.kept.slice(0, 12).join(', ')) : ''}`, mis.kept.length ? mis.kept.length + ' differ' : 'all equal');
      add(mis.excl.length ? 'pending' : 'ok', 'Excluded goals: goal totals against attempts', `${fmt(excl.length)} excluded goals. ${mis.excl.length ? `${mis.excl.length} do not add up, e.g. ${esc(mis.excl.slice(0, 6).join(', '))}: their attempt level rail records are faulty, which is why they are excluded.` : 'All add up.'}`, mis.excl.length + ' flagged');

      // 3 exclusions have reasons and match the trust flags
      const trustBad = new Set(trust.filter(r => r[4] && r[4] !== 'llama_cpp_before_fix').map(r => r[0]));
      const exclIds = new Set(excl.filter(g => g.reason !== 'llama_cpp_before_fix').map(g => g.id));
      const notIn = [...exclIds].filter(id => !trustBad.has(id)), extra = [...trustBad].filter(id => !exclIds.has(id));
      add(notIn.length + extra.length ? 'fail' : 'ok', 'Exclusions are complete and consistent', `Every excluded goal has a reason, and the goals flagged as faulty in the agreement data are exactly the excluded ones (llama.cpp goals aside).${notIn.length ? ' Excluded but not flagged: ' + notIn.join(', ') : ''}${extra.length ? ' Flagged but not excluded: ' + extra.join(', ') : ''}`, `${exclIds.size} goals`);

      // 4 outcome logic
      const odd = S.goals.filter(g => (g.correct === 1 && !g.completed));
      add(odd.length ? 'fail' : 'ok', 'Outcome logic', `A goal judged correct must have completed. ${fmt(S.goals.filter(g => g.correct != null).length)} judged goals checked.${odd.length ? ' Odd: ' + odd.slice(0, 10).map(g => g.id).join(', ') : ''}`, odd.length ? odd.length + ' odd' : 'consistent');

      // 5 CPU split adds up
      step('attempts…');
      const keptAtt = kept.flatMap(g => (attemptsOf(g.id) || []).map(a => ({ g, a })));
      const cpuBad = keptAtt.filter(({ a }) => a.cp && a.cp[0] != null && a.energy[4] > 1 && Math.abs(a.cp[0] + a.cp[1] - a.energy[4]) / a.energy[4] > 0.005);
      add(cpuBad.length ? 'fail' : 'ok', 'CPU_P + CPU_E counters = CPU counter', `On ${fmt(keptAtt.length)} kept attempts, within 0.5%.`, cpuBad.length ? cpuBad.length + ' differ' : 'all add up');

      // 6 phases cover the attempt
      const cov = keptAtt.filter(({ a }) => a.phases?.length).map(({ a }) => sum(a.phases.map(p => p.pkg_J)) / a.energy[0]);
      const cmed = median(cov);
      add(cmed > 0.98 && cmed < 1.01 ? 'ok' : 'fail', 'Agent phases cover their attempt', `Sum of planning, execution and synthesis chip energy over the attempt's chip energy, ${fmt(cov.length)} agent attempts: median ${fmt(100 * cmed, 1)}%, 5th percentile ${fmt(100 * quantile(cov, .05), 1)}%.`, fmt(100 * cmed, 1) + '%');

      // 7 rail sampling rate
      const rate = keptAtt.filter(({ a }) => a.seconds > 4 && a.rails?.soc_pkg).map(({ g, a }) => ({ id: g.id, r: a.rails.soc_pkg[1] / a.seconds }));
      const fast = rate.filter(x => x.r > 15), slow = rate.filter(x => x.r < 5);
      add(fast.length ? 'fail' : 'ok', 'Rail sampling rate on kept attempts', `Samples per second of the SOC_PKG rail on attempts longer than 4 s: median ${fmt(median(rate.map(x => x.r)), 1)} (nominal 10). Above 15 per second would mean duplicated samples; below 5 means long gaps.`, `${fast.length} fast, ${slow.length} slow`);

      // 8 stored checks equal recomputed ones
      const recheck = keptAtt.filter(({ a }) => a.check && a.rails?.soc_pkg && a.energy[0] > 0).map(({ a }) => Math.abs(100 * (a.rails.soc_pkg[0] - a.energy[0]) / a.energy[0] - a.check.soc_pkg_vs_package_pct));
      const dcg = keptAtt.filter(({ a }) => a.check && a.energy[2] > 0).map(({ a }) => Math.abs(100 * (a.energy[3] / a.energy[2] - 1) - a.check.dcgm_vs_gpu_counter_pct));
      const off = recheck.filter(v => v > 0.01).length + dcg.filter(v => v > 0.01).length;
      add(off ? 'fail' : 'ok', 'Stored checks equal recomputed checks', `SOC_PKG versus package and DCGM versus GPU counter, recomputed from the readings for every kept attempt, within 0.01 percentage points.`, off ? off + ' differ' : 'all equal');

      // 9 agreement data equals the attempt readings
      const chk = new Map(keptAtt.map(({ a }) => [a.run, a.check?.soc_pkg_vs_package_pct]));
      const tdiff = trust.filter(r => !r[4] && chk.has(r[1]) && r[3] != null).map(r => Math.abs(Math.abs(r[3]) - Math.abs(chk.get(r[1]))));
      add(tdiff.filter(v => v > 0.001).length ? 'fail' : 'ok', 'Agreement data matches the attempts', `The trust figure's differences against the per attempt checks, ${fmt(tdiff.length)} attempts.`, tdiff.filter(v => v > 0.001).length + ' differ');

      // 10 physics sanity: board above chip, rail sum above SOC_PKG
      const long = keptAtt.filter(({ a }) => a.seconds > 4);
      const below = long.filter(({ a }) => a.energy[1] < a.energy[0]).length;
      const rs = median(long.filter(({ a }) => a.check).map(({ a }) => a.check.rail_sum_vs_soc_pkg_pct));
      add(below ? 'fail' : 'ok', 'Board energy is above chip energy', `On ${fmt(long.length)} kept attempts longer than 4 s, the board can never draw less than the chip it feeds.`, below ? below + ' below' : 'all above');
      add(rs > 0 && rs < 3 ? 'ok' : 'fail', 'Three rails cover the chip', `CPU_GPU + VCORE + PREREG against SOC_PKG, median over kept attempts longer than 4 s.`, signed(rs, 2) + '%');

      // 11 recompute the published results
      step('recomputing published results…');
      const H = headlines(), B = trustBands(trust);
      const W = long.map(({ a }) => [a.energy[0] / a.seconds, a.energy[1] / a.seconds]); const bf = fit(W.map(x => x[0]), W.map(x => x[1]));
      const wr = H.wf.map(w => w.ratio);
      const live = {
        precAgChipPct: -H.prec.change, precLinChipPct: -H.precLin.change, wfXLo: Math.min(...wr), wfXHi: Math.max(...wr),
        rdEngAChip: H.eng.chip.change, rdEngAGpu: H.eng.gpu.change, rdEngADcgm: H.eng.dcgm.change, rdEngACpu: H.eng.cpu.change, rdEngABoard: H.eng.board.change,
        trustLtHalf: B[0].med, trustOneTwo: B[2].med, trustFourEight: B[4].med, trustGeSixteen: B[6].med, boardSlope: bf.k, boardConstW: bf.c,
        lbKeysLin: leaderboardRows('chip').find(r => r.workflow === 'linear')?.common, lbKeysAg: leaderboardRows('chip').find(r => r.workflow === 'agentic')?.common
      };
      const label = { precAgChipPct: 'FP8 saving, agent (chip EpSG, %)', precLinChipPct: 'FP8 saving, single call (%)', wfXLo: 'Agent / single call, lowest', wfXHi: 'Agent / single call, highest', rdEngAChip: 'Engine change, chip (%)', rdEngAGpu: 'Engine change, GPU counter (%)', rdEngADcgm: 'Engine change, DCGM (%)', rdEngACpu: 'Engine change, CPU (%)', rdEngABoard: 'Engine change, board (%)', trustLtHalf: 'Agreement under 0.5 s (%)', trustOneTwo: 'Agreement 1 to 2 s (%)', trustFourEight: 'Agreement 4 to 8 s (%)', trustGeSixteen: 'Agreement at 16 s or more (%)', boardSlope: 'Board fit slope', boardConstW: 'Board fit constant (W)', lbKeysLin: 'Leaderboard tasks, single call', lbKeysAg: 'Leaderboard tasks, agent' };
      if (paper) {
        const rows = Object.keys(live).filter(k => paper[k] != null).map(k => {
          const pv = parseFloat(String(paper[k]).replace(/[$−]/g, m => m === '−' ? '-' : '').replace(/[,+]/g, '').replace('-$', '-'));
          const dec = (String(paper[k]).split('.')[1] || '').replace(/\D/g, '').length;
          const lv = +live[k].toFixed(dec);
          const ok = Math.abs(lv - pv) <= Math.max(10 ** -dec, Math.abs(pv) * 0.02);
          return { k, pv: paper[k], lv: live[k], ok, dec };
        });
        const bad = rows.filter(r => !r.ok);
        add(bad.length ? 'fail' : 'ok', 'Published numbers reproduce', `Each number below is recomputed here from the goal data and compared with the value printed in the paper (within its rounding, or 2%).`, `${rows.length - bad.length}/${rows.length}`);
        list.insertAdjacentHTML('beforeend', ui.table(['Result', 'Paper', 'Recomputed here', ''], rows.map(r => [{ h: esc(label[r.k] || r.k), v: r.k, left: true }, esc(String(r.pv).replace('$-$', '−')), fmt(r.lv, Math.max(r.dec, 0)), r.ok ? '<span class="ok">✔</span>' : '<span class="fail">✘</span>'])));
      } else {
        add('pending', 'Published numbers reproduce', 'paper_values.json is added by the release build; until then the recomputed values are listed for reading.', 'listed');
        list.insertAdjacentHTML('beforeend', ui.table(['Result', 'Recomputed here'], Object.entries(live).map(([k, v]) => [{ h: esc(label[k]), v: k, left: true }, fmt(v, Math.abs(v) < 1 ? 3 : 2)])));
      }
      const n = { ok: report.filter(r => r.status === 'ok').length, fail: report.filter(r => r.status === 'fail').length, pending: report.filter(r => r.status === 'pending').length };
      root.querySelector('#sum').innerHTML = ui.cards([['Checks passed', `<span class="ok">${n.ok}</span>`], ['Findings', `<span class="${n.fail ? 'fail' : 'ok'}">${n.fail}</span>`], ['Notes', `<span class="pending">${n.pending}</span>`], ['Goals checked', fmt(S.goals.length)]]);
      step('done');
      const rep = root.querySelector('#rep'); rep.disabled = false;
      rep.onclick = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify({ when: new Date().toISOString(), source: S.meta.source, checks: report, recomputed: live }, null, 2)], { type: 'application/json' })); a.download = 'gb10bench_verification.json'; a.click(); };
    } catch (e) { add('fail', 'The engine stopped', esc(e.message)); }
    root.querySelector('#go').disabled = false;
  };
  root.querySelector('#go').onclick = go;
  go();
}
