#!/usr/bin/env python3
"""Build the public release database from the measurement store.

Reads the store read only, copies the allowlisted tables, removes text and identifying
columns, adds run flags, a task window rail energy table and analysis views.

  python3 -I scripts/make_release_db.py --dry-run   # report only: tables, columns kept and dropped, rows
  python3 -I scripts/make_release_db.py             # build release/gb10_ai_energy.sqlite

The store is never written to.
"""
import argparse
import pathlib
import sqlite3
import sys

import yaml

ROOT = pathlib.Path(__file__).resolve().parent.parent
CFG = yaml.safe_load((ROOT / "scripts" / "release_config.yaml").read_text())
import os
CFG["store"] = os.environ.get("BENCH_STORE", CFG["store"])
CFG["out_db"] = os.environ.get("BENCH_OUT", CFG["out_db"])
LO, HI = (int(x) for x in os.environ.get("BENCH_RUNS", "140,2015").split(","))


def where(t, s):
    """Rows of table t that belong to the frozen runs LO..HI; s is the schema prefix."""
    r = f"BETWEEN {LO} AND {HI}"
    if t in ("runs", "goal_attempt", "gpu_samples", "power_rail_samples", "run_boundary_reads",
             "run_energy_parts", "llm_interactions", "orchestration_events"):
        return f" WHERE run_id {r}"
    if t == "energy_samples_v2":
        return f" WHERE source_id = 2 AND run_id {r}"
    if t == "energy_sample_domains":
        return (f" WHERE domain_id IN (1, 5, 6, 7) AND sample_id IN "
                f"(SELECT sample_id FROM {s}energy_samples_v2 WHERE source_id = 2 AND run_id {r})")
    if t == "goal_execution":
        return f" WHERE first_run_id {r}"
    if t == "experiments":
        return f" WHERE exp_id IN (SELECT exp_id FROM {s}runs WHERE run_id {r})"
    if t in ("idle_baselines", "idle_baseline_domains"):
        return f" WHERE baseline_id IN (SELECT baseline_id FROM {s}runs WHERE run_id {r})"
    return ""


def columns(con, schema, table):
    return [(r[1], r[2]) for r in con.execute(f"PRAGMA {schema}.table_info('{table}')")]


def keep(col, typ=""):
    c = col.lower()
    if col in CFG["keep_columns"]:
        return True
    if c.endswith("_json"):
        return False
    if any(k in (typ or "").upper() for k in ("INT", "REAL", "FLOA", "DOUB", "NUM", "BOOL")):
        return True
    return not any(w in c for w in CFG["scrub_name_words"])


RAIL_TASK_SQL = """
CREATE TABLE rail_task_energy AS
WITH w AS (
  SELECT run_id, start_time_ns + pre_task_duration_ns AS t0,
         start_time_ns + pre_task_duration_ns + task_duration_ns AS t1
  FROM runs WHERE task_duration_ns > 0 AND pre_task_duration_ns IS NOT NULL)
SELECT p.run_id, r.rail_name,
       SUM(p.power_mw * (MIN(p.timestamp_ns, w.t1) - MAX(p.timestamp_ns - p.interval_ns, w.t0))) / 1e12 AS task_j,
       COUNT(*) AS n_samples, MAX(p.interval_ns) AS max_interval_ns
FROM power_rail_samples p JOIN w ON w.run_id = p.run_id JOIN power_rails r ON r.rail_id = p.rail_id
WHERE p.timestamp_ns > w.t0 AND p.timestamp_ns - p.interval_ns < w.t1
GROUP BY p.run_id, r.rail_name;
"""

VIEWS = """
CREATE VIEW v_run AS
SELECT r.run_id, r.exp_id, e.provider AS engine, e.model_name AS model, e.task_name AS task,
       c.category, r.workflow_type AS workflow, e.experiment_goal,
       r.start_time_ns, r.task_duration_ns / 1e9 AS task_s, r.completion_tokens, r.prompt_tokens,
       r.total_energy_uj / 1e6 AS package_j, r.gpu_spbm_total_uj / 1e6 AS gpu_counter_j,
       r.gpu_total_energy_uj / 1e6 AS dcgm_gpu_j, r.wall_energy_uj / 1e6 AS dc_input_j,
       f.era, f.flag, f.usable
FROM runs r JOIN experiments e ON e.exp_id = r.exp_id
LEFT JOIN task_categories c ON c.task_id = e.task_name
LEFT JOIN release_run_flags f ON f.run_id = r.run_id;

CREATE VIEW v_run_parts AS
SELECT run_id,
  MAX(CASE WHEN part='package'  THEN gross_uj END)/1e6 AS package_gross_j,
  MAX(CASE WHEN part='package'  THEN idle_uj END)/1e6  AS package_idle_j,
  MAX(CASE WHEN part='package'  THEN dynamic_uj END)/1e6 AS package_dynamic_j,
  MAX(CASE WHEN part='gpu'      THEN gross_uj END)/1e6 AS gpu_gross_j,
  MAX(CASE WHEN part='cpu'      THEN gross_uj END)/1e6 AS cpu_gross_j,
  MAX(CASE WHEN part='soc_rest' THEN gross_uj END)/1e6 AS rest_of_chip_gross_j
FROM run_energy_parts WHERE window_name = 'task' GROUP BY run_id;

CREATE VIEW v_run_rails AS
SELECT run_id,
  MAX(CASE WHEN rail_name='dc_input'  THEN task_j END) AS dc_input_rail_j,
  MAX(CASE WHEN rail_name='sys_total' THEN task_j END) AS sys_total_rail_j,
  MAX(CASE WHEN rail_name='soc_pkg'   THEN task_j END) AS soc_pkg_rail_j,
  MAX(CASE WHEN rail_name='cpu_gpu'   THEN task_j END) AS cpu_gpu_rail_j,
  MAX(CASE WHEN rail_name='cpu_p'     THEN task_j END) AS cpu_p_rail_j,
  MAX(CASE WHEN rail_name='cpu_e'     THEN task_j END) AS cpu_e_rail_j,
  MAX(CASE WHEN rail_name='vcore'     THEN task_j END) AS vcore_rail_j,
  MAX(CASE WHEN rail_name='gpu'       THEN task_j END) AS gpu_rail_j,
  MAX(CASE WHEN rail_name='prereg'    THEN task_j END) AS prereg_rail_j,
  MAX(CASE WHEN rail_name='dla'       THEN task_j END) AS dla_rail_j
FROM rail_task_energy GROUP BY run_id;

CREATE VIEW v_run_all AS
SELECT v.*, p.cpu_gross_j, p.rest_of_chip_gross_j, p.package_idle_j, p.package_dynamic_j, rr.*
FROM v_run v LEFT JOIN v_run_parts p ON p.run_id = v.run_id LEFT JOIN v_run_rails rr ON rr.run_id = v.run_id;

CREATE VIEW v_goal AS
SELECT g.goal_id, g.first_run_id, v.engine, v.model, v.task, v.category, v.workflow,
       g.total_attempts, g.success AS completed,
       CASE WHEN g.success_assessed IS NOT NULL AND g.success_criterion NOT IN ('completed','judge','llm_judge')
            THEN g.success_assessed END AS correct_by_rule,
       g.success_criterion, g.task_energy_uj / 1e6 AS goal_package_j, g.wall_energy_uj / 1e6 AS goal_dc_input_j,
       v.era, v.flag, v.usable
FROM goal_execution g JOIN v_run v ON v.run_id = g.first_run_id;
"""


def flags_sql(store_runs_exist=True):
    f = CFG["flags"]
    clean = CFG["eras"]["clean_from_utc"]
    move = CFG["eras"]["move_at_utc"]
    mg = f["memory_growth_session"]
    tp = f["tool_path_not_exercised"]
    tasks = ",".join(f"'{t}'" for t in tp["tasks"])
    ns = lambda t: f"(strftime('%s','{t}')*1000000000)"
    return f"""
CREATE TABLE release_run_flags AS
SELECT r.run_id,
  CASE WHEN r.start_time_ns < {ns(clean)} THEN 'before_filter_cleaning'
       WHEN r.start_time_ns < {ns(move)} THEN 'cleaned' ELSE 'after_move' END AS era,
  CASE
    WHEN r.run_id IN ({",".join(map(str, f["server_down_stored_as_success"]))}) THEN 'server_down_stored_as_success'
    WHEN r.run_id IN ({",".join(map(str, f["duplicated_rail_samples"]))}) THEN 'duplicated_rail_samples'
    WHEN r.workflow_type = '{tp["workflow"]}' AND e.task_name IN ({tasks}) THEN 'tool_path_not_exercised'
    WHEN e.provider = 'llama_server_local' AND r.start_time_ns < {ns(f["llamacpp_invalid_before_utc"])} THEN 'llamacpp_before_fix'
    WHEN e.provider = '{mg["provider"]}' AND e.model_name LIKE '{mg["model_like"]}'
         AND e.experiment_goal LIKE '{mg["goal_like"]}' AND r.start_time_ns < {ns(mg["before_utc"])}
         THEN 'memory_growth_session'
    ELSE NULL END AS flag
FROM runs r JOIN experiments e ON e.exp_id = r.exp_id;
ALTER TABLE release_run_flags ADD COLUMN usable INTEGER;
UPDATE release_run_flags SET usable = CASE
  WHEN era = 'before_filter_cleaning' THEN 0
  WHEN flag IN ('server_down_stored_as_success','duplicated_rail_samples','tool_path_not_exercised','llamacpp_before_fix') THEN 0
  ELSE 1 END;
"""


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true")
    a = ap.parse_args()
    src = sqlite3.connect(f"file:{CFG['store']}?mode=ro", uri=True)
    have = {r[0] for r in src.execute("SELECT name FROM sqlite_master WHERE type='table'")}
    print(f"== runs {LO} to {HI} only; output {CFG['out_db']}")
    print("== tables copied")
    plan = {}
    for t, why in CFG["tables"].items():
        if t not in have:
            print(f"  {t}: NOT IN STORE, skipped")
            continue
        cols = columns(src, "main", t)
        kept = [c for c, t in cols if keep(c, t)]
        dropped = [c for c, t in cols if not keep(c, t)]
        n = src.execute(f"SELECT COUNT(*) FROM {t}{where(t, '')}").fetchone()[0]
        plan[t] = kept
        print(f"  {t}: {n} rows; keep {len(kept)} columns; drop {dropped or 'none'}")
    print("== tables left out:", ", ".join(sorted(have - set(plan))))
    if a.dry_run:
        return 0

    out = ROOT / CFG["out_db"]
    out.parent.mkdir(parents=True, exist_ok=True)
    if out.exists():
        out.unlink()
    con = sqlite3.connect(out)
    con.execute(f"ATTACH DATABASE 'file:{CFG['store']}?mode=ro' AS src")
    for t, kept in plan.items():
        cols = ", ".join(f'"{c}"' for c in kept)
        con.execute(f'CREATE TABLE "{t}" AS SELECT {cols} FROM src."{t}"{where(t, "src.")}')
        if "run_id" in kept:
            con.execute(f'CREATE INDEX "ix_{t}_run" ON "{t}"(run_id)')
        print(f"  copied {t}")
    con.commit()
    con.execute("DETACH DATABASE src")
    con.executescript(flags_sql())
    print("  release_run_flags built")
    con.executescript(RAIL_TASK_SQL)
    con.execute("CREATE INDEX ix_rte ON rail_task_energy(run_id)")
    print("  rail_task_energy built")
    con.executescript(VIEWS)
    con.execute("CREATE TABLE release_info(key TEXT, value TEXT)")
    con.executemany("INSERT INTO release_info VALUES (?,?)", [
        ("built_from", "measurement store, read only"),
        ("runs", f"{LO} to {HI}, the frozen paper release"),
        ("scrubbed", "text, path, host, serial and json columns removed; task ids kept"),
        ("units", "_uj microjoules, _j joules, _ns nanoseconds, _mw milliwatts")])
    con.commit()
    con.execute("VACUUM")
    print(f"== done: {out} ({out.stat().st_size / 1e9:.2f} GB)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
