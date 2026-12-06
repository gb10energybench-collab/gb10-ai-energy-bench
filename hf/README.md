---
license: other
pretty_name: GB10 AI Energy Benchmark
tags: [energy, power, benchmark, llm, agents, nvidia-gb10, measurement]
size_categories: [10M<n<100M]
configs:
  - config_name: goals
    data_files: v_goal.parquet
  - config_name: runs
    data_files: v_run_all.parquet
  - config_name: rail_samples
    data_files: power_rail_samples.parquet
  - config_name: dcgm_samples
    data_files: gpu_samples.parquet
---

# GB10 AI Energy Benchmark

Energy of real AI agent goals on one NVIDIA GB10 (Acer Veriton GN100), recorded with all 15 energy readings at once: 4 firmware counters, 10 firmware power rails at 100 ms, and NVIDIA DCGM GPU energy.

## What is inside

- `gb10_ai_energy.sqlite`: the full release database (tables, views, flags). Open it with any SQLite tool.
- One Parquet file per table and view, with the same columns.
- Leaderboard, guides and example queries: see the code repository (_link added at release_).

About 1,600 AI runs and 1,550 goals: six models, vLLM and SGLang (llama.cpp added as it completes), 57 tasks in 15 categories, linear and agentic workflows, plus idle and sensor test runs.

## What it is for

- **Testing measurement methods.** Every run has counters read at window boundaries plus raw 100 ms rail and DCGM samples. Estimate the energy of short windows your way and compare with the counters.
- **Comparing configurations** on energy per successful goal, at the chip and at the board, from the same goals.
- **Studying the readings themselves:** which agree, which drift, what each tracks.

## Read before use

- Filter on `usable = 1` (table `release_run_flags`). Excluded runs stay in the database with the reason.
- Never pool runs across the era boundary of 2026-11-30 17:15 UTC.
- One session is flagged `memory_growth_session`: its CPU energy rises over the session for a reason unrelated to the model.
- Board energy is internal DC input after the adapter, not AC at the wall.
- No prompts, outputs, paths, host names or serial numbers are included.

## Citation

Added after review.
