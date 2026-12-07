// Learn SQL: 50 tested lessons and a DuckDB playground that runs in the browser.
import { json, esc } from './core.js';

const TABLES = ['goals', 'attempts', 'rails', 'checks', 'phases', 'trust'];
let conn = null, ready = null;

async function engine(status) {
  if (conn) return conn;
  if (ready) return ready;
  ready = (async () => {
    status('loading the SQL engine (DuckDB, about 6 MB, once)…');
    const duckdb = await import('https://cdn.jsdelivr.net/npm/@duckdb/duckdb-wasm@1.29.0/+esm');
    const bundle = await duckdb.selectBundle(duckdb.getJsDelivrBundles());
    const workerUrl = URL.createObjectURL(new Blob([`importScripts("${bundle.mainWorker}");`], { type: 'text/javascript' }));
    const db = new duckdb.AsyncDuckDB(new duckdb.VoidLogger(), new Worker(workerUrl));
    await db.instantiate(bundle.mainModule, bundle.pthreadWorker);
    const c = await db.connect();
    for (const t of TABLES) {
      status(`loading table ${t}…`);
      const txt = await (await fetch(`data/tables/${t}.csv`)).text();
      await db.registerFileText(`${t}.csv`, txt);
      await c.query(`CREATE TABLE ${t} AS SELECT * FROM read_csv_auto('${t}.csv', header = true)`);
    }
    conn = c; status('ready: six tables loaded');
    return c;
  })();
  try { return await ready; } catch (e) { ready = null; throw e; }
}
const show = v => typeof v === 'bigint' ? v.toString() : v instanceof Date ? v.toISOString() : typeof v === 'number' ? (Number.isInteger(v) ? v : +v.toPrecision(6)) : v;

export async function learnView(root, ui) {
  const lessons = await json('data/lessons.json', true) || [];
  const levels = [...new Set(lessons.map(l => l.level))];
  root.innerHTML = ui.head('Learn SQL', '50 lessons, from one goal to the whole paper', `Every lesson runs here, in your browser, on the same six tables as the paper. Each was tested and shows the result you should get. Edit any query and run it again. The lessons are also in <a href="TUTORIAL.md">TUTORIAL.md</a>.`) +
    `<div class="lessons"><div class="panel lessonlist" id="ll">${levels.map(lv => `<h4>${esc(lv)}</h4>` + lessons.filter(l => l.level === lv).map(l => `<button data-id="${l.id}">${l.id}. ${esc(l.title)}</button>`).join('')).join('')}</div>
    <div><div class="panel"><div class="eyebrow" id="lv"></div><h2 id="lt" style="margin-top:6px"></h2><p id="lq"></p>
      <textarea id="sql" spellcheck="false" aria-label="SQL query"></textarea>
      <div class="controls"><button class="primary" id="run">Run <span class="kbd">Ctrl</span>+<span class="kbd">Enter</span></button><button id="reset">Reset lesson</button><button id="tables">Show tables</button><span class="status" id="st">The engine loads when you first run a query.</span></div>
      <p><b>What it teaches:</b> <span id="lte"></span></p><p><b>Expected result:</b> <span id="lex"></span></p></div><div id="res"></div></div></div>`;
  const $ = s => root.querySelector(s); let cur = lessons[0];
  const pick = id => { cur = lessons.find(l => l.id === +id) || lessons[0]; if (!cur) return; root.querySelectorAll('#ll button').forEach(b => b.classList.toggle('on', +b.dataset.id === cur.id)); $('#lv').textContent = `Lesson ${cur.id} · ${cur.level}`; $('#lt').textContent = cur.title; $('#lq').textContent = cur.question; $('#sql').value = cur.sql; $('#lte').textContent = cur.teaches; $('#lex').textContent = cur.expect; $('#res').innerHTML = ''; };
  const run = async (sql = $('#sql').value) => {
    $('#run').disabled = true;
    try {
      const c = await engine(m => $('#st').textContent = m);
      const t0 = performance.now(); const r = await c.query(sql); const ms = performance.now() - t0;
      const keys = r.schema.fields.map(f => f.name), rows = r.toArray().map(x => x.toJSON ? x.toJSON() : x);
      $('#st').textContent = `${rows.length} rows in ${ms.toFixed(0)} ms`;
      $('#res').innerHTML = ui.table(keys.map(esc), rows.slice(0, 200).map(row => keys.map(k => esc(show(row[k])))));
    } catch (e) { $('#st').textContent = 'error'; $('#res').innerHTML = `<div class="note fail">${esc(e.message)}</div>`; }
    $('#run').disabled = false;
  };
  root.querySelectorAll('#ll button').forEach(b => b.onclick = () => pick(b.dataset.id));
  $('#run').onclick = () => run(); $('#reset').onclick = () => pick(cur?.id);
  $('#tables').onclick = () => run(`SELECT table_name, column_name, data_type FROM information_schema.columns WHERE table_schema = 'main' ORDER BY table_name, ordinal_position`);
  $('#sql').onkeydown = e => { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); run(); } };
  if (lessons.length) pick(lessons[0].id); else $('#lq').textContent = 'lessons.json is missing from this build.';
}
