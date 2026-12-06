# GB10 AI Energy Benchmark

Energy of real AI agent goals on the NVIDIA GB10, measured with all 15 of the chip's energy readings at once, every number checked.

- **Leaderboard:** [leaderboard/LEADERBOARD.md](leaderboard/LEADERBOARD.md)
- **Dataset:** one SQLite database (and the same tables as Parquet) on Hugging Face: _link added at release_
- **Guides:** [the 15 readings](docs/READINGS.md) · [data model](docs/DATA_MODEL.md) · [example queries](docs/QUERIES.md)

## What is measured

One machine: an Acer Veriton GN100 (NVIDIA GB10: Grace CPU with 10 performance and 10 efficiency cores, Blackwell GPU, 128 GB shared memory).
Six models, two main serving engines (vLLM, SGLang; llama.cpp runs are added as they complete), 57 tasks in 15 categories, linear and agentic workflows.

For every attempt of every goal:

| Kind | Readings | How the energy is obtained |
|---|---|---|
| Firmware energy counters | package (whole chip), GPU, CPU performance cores, CPU efficiency cores | counter read at the start and end of the task window |
| Firmware power rails | dc_input, sys_total, soc_pkg, cpu_gpu, cpu_p, cpu_e, vcore, gpu, prereg, dla | 100 ms power samples, each shared by its time overlap with the window |
| NVIDIA DCGM | GPU energy | driver counter, its own refresh timing |

A **goal** is one task given to the agent. It may take several attempts. It is **successful** when a fixed rule judges the answer correct.
**Energy per successful goal** = energy of all attempts of the judged goals, divided by the goals answered correctly.

## Quick start

```bash
pip install -r requirements.txt
sqlite3 gb10_ai_energy.sqlite "SELECT * FROM v_goal LIMIT 5;"
```

```python
import sqlite3, pandas as pd
con = sqlite3.connect("gb10_ai_energy.sqlite")
runs = pd.read_sql("SELECT * FROM v_run_all WHERE usable = 1", con)
```

Start with the views:

| View | One row per | Use it for |
|---|---|---|
| `v_goal` | goal | success, energy of all attempts, engine, model, task |
| `v_run_all` | run (one attempt window) | every reading over the task window, side by side |
| `v_run_parts` | run | package split into GPU, CPU, rest of chip; idle and above idle |
| `v_run_rails` | run | the 10 rails over the task window |

Always filter on `usable = 1` unless you study the excluded runs on purpose. See flags below.

## Five things the data shows

1. **Overlapping readings agree on long goals.** The soc_pkg rail matches the package counter within 0.1 % on goals over 16 s, and cpu_gpu matches CPU plus GPU counters within 0.3 %.
2. **Short goals are hard.** The same two readings differ by about 10 % below 0.5 s, 2 to 3 % at 0.5 to 2 s, 0.5 % at 4 to 8 s.
3. **Two GPU numbers.** DCGM reports 78 to 80 % of the firmware GPU counter on every configuration (long goals).
4. **The rails add up.** cpu_gpu + vcore + prereg comes to 1.5 to 1.9 % above soc_pkg on every goal; vcore and prereg track the part of the chip outside the GPU and CPU cores.
5. **The board follows the chip.** Over the task window, dc_input averages about 124 W while the package averages about 87 W.

Each comes with the query that reproduces it in [docs/QUERIES.md](docs/QUERIES.md).

## Flags and exclusions

Table `release_run_flags` marks every run. `usable = 0` runs are kept in the database but left out of every published number.

| Flag | Runs | Why | Usable |
|---|---|---|---|
| `before_filter_cleaning` (era) | runs before 2026-11-30 17:15 UTC | machine air filter cleaned at that time; never pooled across it | no |
| `duplicated_rail_samples` | 10 | rail samples written more than once; rail values wrong, counters fine | no |
| `server_down_stored_as_success` | 2 | model server unreachable, error text stored as answer | no |
| `tool_path_not_exercised` | agentic runs of 7 tool tasks | tools were not offered, the model imagined the tool output | no |
| `llamacpp_before_fix` | llama.cpp runs before a model call fix | invalid calls | no |
| `memory_growth_session` | first vLLM Mistral 7B session | the agent process grew from about 0.8 to 28 GB of memory; CPU energy rose over the session while GPU energy did not | yes, flagged |

## Regenerate everything

```bash
python3 -I scripts/make_leaderboard.py --db gb10_ai_energy.sqlite --release v1.0
```

The owners rebuild the database from the measurement store with `scripts/make_release_db.py` (read only on the store) and export Parquet with `scripts/export_parquet.py`. Each release is frozen with its version and date; new runs go into a new release, so published numbers never change.

## Privacy and content

No prompts, model outputs, file paths, host names or serial numbers. Tasks are identified by id and category.

## Limits

One machine. Board energy is internal DC input after the power adapter, not AC at the wall socket. Rail names come from the firmware labels; which circuits each rail covers is not documented by NVIDIA, so the guides describe what the data shows, not the wiring.

## Licence and citation

Code: _to be chosen at release_. Data: _to be chosen at release_.
Citation: _added after review_ (the paper is under double blind review).
