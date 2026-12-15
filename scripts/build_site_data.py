"""Adds the release files to the website: paper values, sample traces and the manifest.

Reads the web inputs package (folder or .tar.gz) built by the paper pipeline and writes into site/data/:
  paper_values.json   every \\defval key of the paper's values.tex (used by the Verify page)
  trace_1645.json     power over time for goal 1645 (and trace_882.json), from the example traces
  manifest.json       release version, build time, input archive hash and SHA-256 of every data file

Run from the repository root:
  python scripts/build_site_data.py --inputs /path/to/gb10bench_web_inputs.tar.gz --release v1.0
"""
import argparse
import csv
import datetime
import hashlib
import io
import json
import pathlib
import re
import sys
import tarfile

ROOT = pathlib.Path(__file__).resolve().parent.parent
DATA = ROOT / "site" / "data"


def log(m):
    print(m, flush=True)


class Inputs:
    """Read files from the web inputs package, whether a folder or a .tar.gz."""
    def __init__(self, path):
        self.path = pathlib.Path(path)
        self.tar = tarfile.open(self.path) if self.path.suffix == ".gz" else None
        self.prefix = ""
        if self.tar:
            names = self.tar.getnames()
            top = {n.split("/")[0] for n in names}
            self.prefix = (list(top)[0] + "/") if len(top) == 1 else ""

    def read(self, rel):
        if self.tar:
            try:
                return self.tar.extractfile(self.prefix + rel).read().decode("utf-8", "replace")
            except (KeyError, AttributeError):
                return None
        p = self.path / rel
        return p.read_text(errors="replace") if p.exists() else None

    def sha256(self):
        return hashlib.sha256(self.path.read_bytes()).hexdigest() if self.path.is_file() else None


def paper_values(inp):
    tex = inp.read("paper/generated/values.tex")
    if tex is None:
        log("  values.tex not in the inputs: paper_values.json not written")
        return
    vals = {}
    for k, v in re.findall(r"\\defval\{([A-Za-z]+)\}\{([^}]*(?:\}[^\\\n]*)?)\}", tex):
        vals[k] = v.replace("$-$", "-").strip()
    (DATA / "paper_values.json").write_text(json.dumps(vals, indent=1, sort_keys=True))
    log(f"  paper_values.json: {len(vals)} keys")


def traces(inp):
    txt = inp.read("traces/counter_and_dcgm_samples_goals_1645_882.csv")
    if txt is None:
        log("  example traces not in the inputs: no trace files written")
        return
    rows = list(csv.DictReader(io.StringIO(txt)))
    rails_txt = inp.read("traces/rail_samples_goals_1645_882.csv")
    rails = list(csv.DictReader(io.StringIO(rails_txt))) if rails_txt else []
    for goal in sorted({r["goal_id"] for r in rows}):
        g = [r for r in rows if r["goal_id"] == goal]
        attempts = sorted({int(r["attempt_number"]) for r in g})
        offset, windows, series = 0.0, [], {}
        for a in attempts:
            ga = [r for r in g if int(r["attempt_number"]) == a]
            ts = [float(r["t_rel_s"]) for r in ga]
            t0, t1 = min(ts), max(ts)
            in_win = [float(r["t_rel_s"]) for r in ga if r.get("in_task_window") in ("True", "true", "1")]
            win_end = max(in_win) if in_win else t1
            windows.append({"attempt": a, "start": round(offset, 3), "end": round(offset + win_end, 3)})
            for r in ga:
                name = label(r.get("source", ""), r.get("domain", ""))
                if not name or r.get("power_W") in ("", None):
                    continue
                series.setdefault(name, []).append([round(offset + float(r["t_rel_s"]), 3), round(float(r["power_W"]), 2)])
            board = [r for r in rails if r.get("goal_id") == goal and str(r.get("attempt_number")) == str(a)
                     and r.get("rail_name", r.get("rail", "")).lower() == "dc_input"]
            pcol = next((c for c in ("power_w", "power_watts", "watts", "value_w", "value") if board and c in board[0]), None)
            if pcol:
                for r in board:
                    if r.get(pcol) not in ("", None):
                        series.setdefault("DC_INPUT", []).append([round(offset + float(r["t_rel_s"]), 3), round(float(r[pcol]), 2)])
            offset += (t1 - t0) + 1.0
        out = {"goal": int(goal), "windows": windows,
               "series": [{"name": n, "points": sorted(p)} for n, p in sorted(series.items())]}
        outcome = {}
        det = DATA / "details.json"
        if det.exists():
            d = json.loads(det.read_text()).get(str(goal), [])
            outcome = {a["attempt"]: a["outcome"] for a in d}
        for w in out["windows"]:
            w["outcome"] = outcome.get(w["attempt"], "")
        (DATA / f"trace_{goal}.json").write_text(json.dumps(out, separators=(",", ":")))
        log(f"  trace_{goal}.json: {len(out['series'])} series, {len(windows)} attempts")


def label(source, domain):
    s, d = source.upper(), domain.upper()
    if "DCGM" in s:
        return "DCGM"
    if "PACKAGE" in d or d == "PKG":
        return "Chip"
    if d == "GPU":
        return "GPU"
    if d in ("CPU_P", "CORE_P"):
        return "CPU_P"
    if d in ("CPU_E", "CORE_E"):
        return "CPU_E"
    return None


def manifest(inp, release):
    files = []
    for p in sorted(DATA.rglob("*")):
        if p.is_file() and p.name != "manifest.json":
            files.append({"path": str(p.relative_to(ROOT / "site")), "bytes": p.stat().st_size,
                          "sha256": hashlib.sha256(p.read_bytes()).hexdigest()})
    m = {"release": release, "built_utc": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%d %H:%M UTC"),
         "inputs_sha256": inp.sha256(), "files": files}
    (DATA / "manifest.json").write_text(json.dumps(m, indent=1))
    log(f"  manifest.json: {len(files)} files")


def paper_leaderboard(inp):
    try:
        t = inp.read("paper/generated/leaderboard_paper.json")
    except Exception:
        t = None
    if not t:
        log("  leaderboard_paper.json not in the inputs: paper leaderboard not written")
        return
    (DATA / "leaderboard_paper.json").write_text(t)
    try:
        ge = inp.read("paper/generated/goal_energy.json")
    except Exception:
        ge = None
    if ge:
        (DATA / "goal_energy.json").write_text(ge)
        log("  goal_energy.json: every goal in the terms of its GoalMeter report")
    log("  leaderboard_paper.json: the paper's Table V at every reading")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--inputs", required=True, help="gb10bench_web_inputs.tar.gz or its unpacked folder")
    ap.add_argument("--release", default="v1.0")
    a = ap.parse_args()
    inp = Inputs(a.inputs)
    log(f"building site data from {inp.path.name}...")
    paper_values(inp)
    paper_leaderboard(inp)
    traces(inp)
    manifest(inp, a.release)
    log("done; run scripts/check_anonymity.sh before pushing")
    return 0


if __name__ == "__main__":
    sys.exit(main())
