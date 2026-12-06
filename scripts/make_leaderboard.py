#!/usr/bin/env python3
"""Make the GB10 AI energy leaderboard from the release database.

  python3 -I scripts/make_leaderboard.py [--db release/gb10_ai_energy.sqlite] [--release v1.0]

Writes leaderboard/LEADERBOARD.md, leaderboard.csv and leaderboard.json.
Two tables: MATCHED (only tasks every configuration judged, directly comparable) and
FULL (every judged goal of each configuration, with its task count).
Energy per successful goal = energy of all attempts of the judged goals / goals correct by rule.
"""
import argparse
import datetime as dt
import json
import pathlib
import sqlite3
import sys

import pandas as pd

ROOT = pathlib.Path(__file__).resolve().parent.parent
SWEEP = "Energy per meter and window, traffic and temperature across task types%"

Q = f"""
SELECT g.goal_id, g.engine, g.model, g.task, g.workflow, g.correct_by_rule, g.goal_package_j, g.goal_dc_input_j,
       g.flag, r.start_time_ns, r.task_s, r.completion_tokens, r.package_j, r.gpu_counter_j, r.dcgm_gpu_j,
       r.cpu_gross_j, r.rest_of_chip_gross_j
FROM v_goal g JOIN v_run_all r ON r.run_id = g.first_run_id
WHERE g.usable = 1 AND g.correct_by_rule IS NOT NULL AND r.experiment_goal LIKE '{SWEEP}'
"""

ENGINE = {"vllm_local": "vLLM", "sglang_local": "SGLang", "llama_server_local": "llama.cpp"}


def table(d: pd.DataFrame) -> pd.DataFrame:
    g = d.groupby("config")
    s = g.agg(tasks=("key", "nunique"), goals=("goal_id", "size"), correct=("correct_by_rule", "sum"),
              chip=("goal_package_j", "sum"), board=("goal_dc_input_j", "sum"), pkg=("package_j", "sum"),
              gpu=("gpu_counter_j", "sum"), cpu=("cpu_gross_j", "sum"), rest=("rest_of_chip_gross_j", "sum"),
              dcgm=("dcgm_gpu_j", "sum"), secs=("task_s", "sum"), tok=("completion_tokens", "sum"),
              flag=("flag", lambda x: ", ".join(sorted({f for f in x if isinstance(f, str)}))))
    o = pd.DataFrame({
        "Task pairs": s.tasks, "Goals": s.goals, "Success %": 100 * s.correct / s.goals,
        "Chip J / successful goal": s.chip / s.correct, "Board J / successful goal": s.board / s.correct,
        "Chip J / output token": s.pkg / s.tok, "Tokens / s": s.tok / s.secs, "s / goal": s.secs / s.goals,
        "GPU %": 100 * s.gpu / s.pkg, "CPU %": 100 * s.cpu / s.pkg, "Rest of chip %": 100 * s.rest / s.pkg,
        "DCGM % of GPU counter": 100 * s.dcgm / s.gpu, "Flag": s.flag})
    return o.sort_values("Chip J / successful goal")


def md(o: pd.DataFrame) -> str:
    fmt = {"Success %": "{:.0f}", "Chip J / successful goal": "{:,.0f}", "Board J / successful goal": "{:,.0f}",
           "Chip J / output token": "{:.2f}", "Tokens / s": "{:.1f}", "s / goal": "{:.1f}", "GPU %": "{:.0f}",
           "CPU %": "{:.0f}", "Rest of chip %": "{:.0f}", "DCGM % of GPU counter": "{:.1f}"}
    cols = ["Configuration"] + list(o.columns)
    lines = ["| " + " | ".join(cols) + " |", "|" + "---|" * len(cols)]
    for name, row in o.iterrows():
        cells = [name] + [fmt[c].format(row[c]) if c in fmt else str(row[c]) for c in o.columns]
        lines.append("| " + " | ".join(cells) + " |")
    return "\n".join(lines)


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--db", default=str(ROOT / "release" / "gb10_ai_energy.sqlite"))
    ap.add_argument("--release", default="v1.0")
    a = ap.parse_args()
    con = sqlite3.connect(f"file:{a.db}?mode=ro", uri=True)
    d = pd.read_sql(Q, con)
    d = d.sort_values("start_time_ns").drop_duplicates(["engine", "model", "task", "workflow"])  # first run per pair
    d["config"] = d.engine.map(ENGINE).fillna(d.engine) + " · " + d.model.str.replace(r" \(.*", "", regex=True)
    d["key"] = d.task + " | " + d.workflow
    full = table(d)
    sets = [set(x.key) for _, x in d.groupby("config")]
    common = set.intersection(*sets) if sets else set()
    matched = table(d[d.key.isin(common)]) if common else pd.DataFrame()

    out = ROOT / "leaderboard"
    out.mkdir(exist_ok=True)
    today = dt.date.today().isoformat()
    text = [f"# GB10 AI energy leaderboard ({a.release}, {today})", "",
            "Machine: NVIDIA GB10 (Acer Veriton GN100). Chip = SoC package counter over the task window, all attempts.",
            "Board = internal DC input after the adapter (not AC at the wall). Success = correct by a fixed rule.",
            "Energy per successful goal = energy of all attempts of the judged goals / goals correct.", "",
            f"## Matched tasks ({len(common)} task and workflow pairs judged by every configuration)", "",
            md(matched) if len(matched) else "_no task judged by every configuration_", "",
            "## All judged goals (rows are not strictly comparable: task sets differ)", "", md(full), "",
            "Flags: memory_growth_session = the agent process grew in memory during this session, raising CPU energy; "
            "see the dataset card. Rows regenerate from the release database with scripts/make_leaderboard.py."]
    (out / "LEADERBOARD.md").write_text("\n".join(text) + "\n")
    both = pd.concat({"matched": matched, "full": full}, names=["table", "configuration"]) if len(matched) else full
    both.round(3).to_csv(out / "leaderboard.csv")
    (out / "leaderboard.json").write_text(json.dumps({"release": a.release, "date": today, "matched_pairs": len(common),
        "matched": matched.round(3).reset_index().to_dict("records") if len(matched) else [],
        "full": full.round(3).reset_index().to_dict("records")}, indent=1))
    print(f"matched pairs {len(common)}; configurations {len(full)}; wrote {out}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
