# Data model

Units in column names: `_uj` microjoules, `_j` joules, `_ns` nanoseconds (Unix epoch for timestamps), `_mw` milliwatts, `_s` seconds.

## How the tables connect

```
experiments (exp_id) ──< runs (run_id) ──< power_rail_samples, gpu_samples, thermal_samples, run_boundary_reads,
                                │            run_energy_parts, rail_task_energy, llm_interactions, release_run_flags
goal_execution (goal_id) ──< goal_attempt (attempt_id) ──> runs (run_id)
goal_execution.first_run_id ──> runs.run_id
power_rail_samples.rail_id ──> power_rails.rail_id
runs.baseline_id ──> idle_baselines.baseline_id ──< idle_baseline_domains ──> energy_domains
experiments.task_name ──> task_categories.task_id
```

## Windows

Each run has three windows: **pre** (harness setup), **task** (the agent works on the goal), **post** (wrap up).
All published energy is over the **task** window: `t0 = start_time_ns + pre_task_duration_ns`, `t1 = t0 + task_duration_ns`.

## Tables

| Table | One row per | Key columns |
|---|---|---|
| `experiments` | experiment | `exp_id`, `provider` (engine), `model_name`, `task_name`, `workflow_type`, `experiment_goal` |
| `runs` | run (one attempt) | `run_id`, `exp_id`, durations, `total_energy_uj` (package counter), `gpu_spbm_total_uj` (firmware GPU counter), `gpu_total_energy_uj` (DCGM), `wall_energy_uj` (dc_input), tokens, temperatures |
| `goal_execution` | goal | `goal_id`, `first_run_id`, `total_attempts`, `success` (completed), `success_assessed` (correct), `success_criterion`, `task_energy_uj` (all attempts) |
| `goal_attempt` | attempt | `goal_id`, `run_id`, `attempt_number`, `is_winning`, `outcome` |
| `run_energy_parts` | run, window, part | `part` in package, gpu, cpu, soc_rest; `gross_uj`, `idle_uj`, `dynamic_uj` |
| `run_boundary_reads` | counter read | each counter at the window boundaries |
| `power_rails` | rail | `rail_id`, `rail_name`, firmware label and parent as named by the driver |
| `power_rail_samples` | rail sample | `run_id`, `timestamp_ns` (end of sample), `interval_ns`, `rail_id`, `power_mw` |
| `gpu_samples` | DCGM sample | `run_id`, `sample_start_ns`, `sample_end_ns`, `energy_uj`, `power_mw` |
| `rail_task_energy` | run, rail | `task_j`: rail energy over the task window, samples shared by overlap |
| `idle_baselines`, `idle_baseline_domains` | baseline, reading | idle power of each reading (`power_watts`, `std_watts`) |
| `energy_domains` | reading | name, meaning, unit, cumulative or sampled |
| `llm_interactions` | model call | tokens and timing per call (no text) |
| `thermal_samples` | temperature sample | temperatures per run |
| `task_categories` | task | `task_id`, `category` |
| `release_run_flags` | run | `era`, `flag`, `usable` |
| `release_info` | fact | how the release was built |

## Gross, idle, above idle

Gross is what the reading recorded over the window. Idle is the reading's idle power (mean minus two standard deviations of the baseline) times the window length. Above idle (`dynamic`) is gross minus idle. It can be slightly negative for the CPU on engines that keep the CPU busy while idle (about 70 % of SGLang runs, 0.1 % of vLLM runs).
