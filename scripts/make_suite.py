"""Generate the GB10Bench suite: the exact definition of what the benchmark measured.

The task list and the setups are taken from site/data/goals.json, so the suite covers exactly the leaderboard.
Inputs (paths on the command line, never stored in the repository):
  --tasks   the task catalogue (YAML, top-level 'tasks' list)      --models  model and generation settings (YAML)
  --store   the measurement store (read only), for the judge rubrics in task_quality_config (optional)
  --rules   the success rules file (JSON, optional)
Writes suite/ and site/data/suite/ (tasks.json, setups.json, harness.json, rubrics.json, rules.json, PROTOCOL.md,
version.json). Fields are copied as they are; values that look like local paths, secrets or internal names are blanked.
"""
import argparse, hashlib, json, pathlib, re, shutil, sqlite3, sys
import yaml

ROOT = pathlib.Path(__file__).resolve().parent.parent
SECRET = re.compile(r"(key|token|secret|password|passwd|credential|api_base|base_url|endpoint|host|script|launcher|command)", re.I)
LOCAL = re.compile(r"(/h[o]me/|/m[n]t/|/Users/|C:\\\\|~/|\$[A-Z_]*STACK|a[l]ems|h[e]atguard)", re.I)


def clean(x):
    if isinstance(x, dict):
        return {k: clean(v) for k, v in x.items() if not SECRET.search(str(k))}
    if isinstance(x, list):
        return [clean(v) for v in x]
    if isinstance(x, str) and LOCAL.search(x):
        return "(internal value removed)"
    return x


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--tasks", required=True); ap.add_argument("--models", required=True)
    ap.add_argument("--store"); ap.add_argument("--rules"); ap.add_argument("--version", default="1.0")
    a = ap.parse_args()
    g = json.loads((ROOT / "site/data/goals.json").read_text())
    rows = [dict(zip(g["keys"], r)) for r in g["goals"]]
    keep = {r["task"] for r in rows if r.get("task")}
    cats = {r["task"]: r.get("category") for r in rows}
    cat = yaml.safe_load(open(a.tasks)); allt = cat.get("tasks", cat) if isinstance(cat, dict) else cat
    tasks = sorted([dict(clean(t), leaderboard_category=cats.get(t["id"])) for t in allt if isinstance(t, dict) and t.get("id") in keep], key=lambda t: t["id"])
    missing = sorted(keep - {t["id"] for t in tasks})
    setups = sorted({(r.get("model"), r.get("engine")) for r in rows if r.get("model")})
    setups = [{"setup": f"{m} · {e}", "model": m, "engine": e, "requests": "one request at a time"} for m, e in setups]
    models_cfg = clean(yaml.safe_load(open(a.models)))
    harness = {"workflows": {"linear": "single call: the task prompt is sent to the model once; its answer is scored",
                             "agentic": "agent: the model plans, may call the task's tools, and writes a final answer (planning, execution, synthesis)"},
               "generation": {k: v for k, v in (models_cfg.items() if isinstance(models_cfg, dict) else []) if not isinstance(v, (dict, list))},
               "model_settings_file": models_cfg,
               "to_confirm": ["agent step limit", "attempt limit and retry rule", "per-attempt timeout", "engine versions and launch flags"]}
    rubrics = None
    if a.store:
        con = sqlite3.connect(f"file:{a.store}?mode=ro", uri=True)
        cur = con.execute("SELECT task_category, metric_type, judge_method, threshold, rubric, success_threshold FROM task_quality_config")
        cols = [c[0] for c in cur.description]; rubrics = clean([dict(zip(cols, r)) for r in cur.fetchall()])
    rules = clean(json.load(open(a.rules))) if a.rules else None
    parts = {"tasks.json": tasks, "setups.json": setups, "harness.json": harness, "rubrics.json": rubrics, "rules.json": rules}
    fp = hashlib.sha256(json.dumps(parts, sort_keys=True, separators=(",", ":")).encode()).hexdigest()[:12]
    out = ROOT / "suite"; out.mkdir(exist_ok=True); site = ROOT / "site/data/suite"; site.mkdir(parents=True, exist_ok=True)
    for k, v in parts.items():
        if v is not None:
            (out / k).write_text(json.dumps(v, indent=1, ensure_ascii=False)); shutil.copy2(out / k, site / k)
    shutil.copy2(ROOT / "scripts/PROTOCOL_template.md", out / "PROTOCOL.md")
    ver = {"suite": f"v{a.version}", "fingerprint": fp, "tasks": len(tasks), "setups": len(setups)}
    (out / "VERSION").write_text(f"GB10Bench Suite v{a.version}\nfingerprint {fp}\ntasks {len(tasks)}\nsetups {len(setups)}\n")
    (site / "version.json").write_text(json.dumps(ver))
    print(f"GB10Bench Suite v{a.version} · fingerprint {fp} · {len(tasks)} tasks · {len(setups)} setups", flush=True)
    if missing:
        print(f"WARNING: {len(missing)} leaderboard tasks not in the catalogue: {missing[:12]}", flush=True)
    print("to confirm in harness.json:", ", ".join(harness["to_confirm"]), flush=True)


if __name__ == "__main__":
    sys.exit(main())
