# The data the site uses

All files are in `site/data/`. Energy in joules, time in seconds.

## Files

1. `goals.json`: one row per goal, as `keys` plus rows: id, model, engine, workflow, task, category, experiment, completed, correct (1, 0 or null), reason (exclusion), flag, chip, board, gpu, dcgm, cpu, seconds, tokens. `source` is the SHA-256 of the input archive.
2. `details.json`: for every goal id, its attempts: attempt, run, outcome, reason, energy (chip, board, GPU counter, DCGM, CPU), seconds, rails (ten rails, each energy and sample count), cp (CPU_P and CPU_E counters), idle, check (six agreement checks) and phases (planning, execution, synthesis with time, chip, GPU, CPU_P and CPU_E energy).
3. `trust.json`: one row per attempt: goal, run, task seconds, SOC_PKG versus package difference in percent, faulty record reason.
4. `tables/*.csv`: the six SQL tables of the playground and the tutorial: goals, attempts, rails, checks, phases, trust. Empty cells are missing values (NULL in SQL).
5. `lessons.json`: the 50 SQL lessons with their tested expected results.
6. Added by `scripts/build_site_data.py`: `paper_values.json` (the paper's printed values), `trace_1645.json` and `trace_882.json` (power over time from raw samples), `manifest.json` (release, build time and SHA-256 of every data file).

## SQL tables

1. goals(id, model, engine, workflow, task, category, experiment, completed, correct, exclusion, flag, chip_j, board_j, gpu_j, dcgm_j, cpu_j, seconds, tokens)
2. attempts(goal_id, attempt, run_id, outcome, failure, seconds, chip_j, board_j, gpu_j, dcgm_j, cpu_j, cpu_p_j, cpu_e_j, idle_j)
3. rails(goal_id, attempt, run_id, rail, energy_j, samples)
4. checks(goal_id, attempt, run_id, soc_pkg_vs_package_pct, rail_sum_vs_soc_pkg_pct, cpu_gpu_rail_vs_counters_pct, gpu_rail_vs_counter_pct, dcgm_vs_gpu_counter_pct, sys_total_minus_dc_input_w)
5. phases(goal_id, attempt, run_id, phase, seconds, chip_j, gpu_j, cpu_p_j, cpu_e_j)
6. trust(goal_id, run_id, seconds, diff_pct, flag)

In SQL, write `coalesce(exclusion, '') = ''` to select kept goals, because empty cells load as NULL.
