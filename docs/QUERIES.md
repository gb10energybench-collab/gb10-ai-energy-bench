# Example queries

Every query runs on `gb10_ai_energy.sqlite` with the `sqlite3` command or `pandas.read_sql`.
Numbers in the comments come from release v1.0.

## 1. One goal through every reading

```sql
SELECT g.goal_id, r.task_s, r.dc_input_j, r.package_j, r.gpu_counter_j, r.dcgm_gpu_j,
       r.cpu_gross_j, r.rest_of_chip_gross_j, r.soc_pkg_rail_j, r.cpu_gpu_rail_j
FROM v_goal g JOIN v_run_all r ON r.run_id = g.first_run_id
WHERE g.goal_id = 881;
-- 25.4 s: board 3,337 J, chip 2,379 J (rail 2,380 J), GPU 1,501 J, DCGM 1,176 J, CPU 240 J, rest 639 J
```

## 2. Do two readings of the same thing agree, and how does that depend on goal length?

```sql
SELECT CASE WHEN task_s < 0.5 THEN 'a <0.5s' WHEN task_s < 1 THEN 'b 0.5-1s' WHEN task_s < 2 THEN 'c 1-2s'
            WHEN task_s < 4 THEN 'd 2-4s' WHEN task_s < 8 THEN 'e 4-8s' WHEN task_s < 16 THEN 'f 8-16s'
            ELSE 'g >=16s' END AS length,
       COUNT(*) AS runs,
       ROUND(AVG(ABS(100.0 * (soc_pkg_rail_j - package_j) / package_j)), 2) AS mean_abs_pct
FROM v_run_all WHERE usable = 1 AND engine != 'benchmark'
GROUP BY 1 ORDER BY 1;
-- about 10 % below 0.5 s, 0.5 % at 4 to 8 s, 0.1 % at 16 s and longer
```

## 3. DCGM against the firmware GPU counter, per configuration

```sql
SELECT engine, model, ROUND(100.0 * SUM(dcgm_gpu_j) / SUM(gpu_counter_j), 1) AS dcgm_pct_of_gpu_counter
FROM v_run_all
WHERE usable = 1 AND engine != 'benchmark' AND experiment_goal LIKE 'Energy per meter%'
GROUP BY 1, 2;
-- 78.5 to 80.2 % on every configuration
```

## 4. The rails add up

```sql
SELECT ROUND(AVG(100.0 * (cpu_gpu_rail_j + vcore_rail_j + prereg_rail_j - soc_pkg_rail_j) / soc_pkg_rail_j), 2)
       AS pct_above_soc_pkg, COUNT(*) AS runs
FROM v_run_all WHERE usable = 1 AND task_s > 4 AND engine != 'benchmark';
-- 1.7 % above, on every goal
```

## 5. Average power of each reading during AI work

```sql
SELECT ROUND(AVG(dc_input_j / task_s), 1) AS board_w, ROUND(AVG(package_j / task_s), 1) AS chip_w,
       ROUND(AVG(gpu_counter_j / task_s), 1) AS gpu_w, ROUND(AVG(cpu_gross_j / task_s), 1) AS cpu_w,
       ROUND(AVG(rest_of_chip_gross_j / task_s), 1) AS rest_w
FROM v_run_all WHERE usable = 1 AND engine != 'benchmark' AND task_s > 4;
```

## 6. Energy per successful goal for one configuration

```sql
SELECT engine, model, COUNT(*) AS judged_goals, SUM(correct_by_rule) AS correct,
       ROUND(SUM(goal_package_j) / SUM(correct_by_rule)) AS chip_j_per_successful_goal,
       ROUND(SUM(goal_dc_input_j) / SUM(correct_by_rule)) AS board_j_per_successful_goal
FROM v_goal WHERE usable = 1 AND correct_by_rule IS NOT NULL
GROUP BY 1, 2 ORDER BY chip_j_per_successful_goal;
```

## 7. Where the chip energy of one goal went, idle and above idle

```sql
SELECT window_name, part, gross_uj / 1e6 AS gross_j, idle_uj / 1e6 AS idle_j, dynamic_uj / 1e6 AS above_idle_j
FROM run_energy_parts WHERE run_id = 932 ORDER BY window_name, part;
```

GPU, CPU and rest of chip split the package by part. Idle and above idle split the same package another way. Do not add idle beside the parts: that counts it twice.

## 8. Watch a session drift (the memory growth session)

```sql
SELECT strftime('%H', start_time_ns / 1e9, 'unixepoch') AS hour_utc, COUNT(*) AS runs,
       ROUND(AVG(cpu_gross_j / task_s), 2) AS cpu_w, ROUND(AVG(gpu_counter_j / task_s), 2) AS gpu_w
FROM v_run_all WHERE flag = 'memory_growth_session' AND task_s > 2
GROUP BY 1 ORDER BY MIN(start_time_ns);
-- CPU power climbs over the session while GPU power stays flat
```

## 9. Find suspicious records with two chip readings

```sql
SELECT run_id, task_s, package_j, soc_pkg_rail_j, ROUND(soc_pkg_rail_j / package_j, 2) AS ratio, flag
FROM v_run_all WHERE task_s > 8 AND ABS(soc_pkg_rail_j / package_j - 1) > 0.05;
-- the duplicated rail records stand out at about 7 times
```

## 10. Raw samples of one run

```sql
SELECT r.rail_name, p.timestamp_ns, p.interval_ns, p.power_mw
FROM power_rail_samples p JOIN power_rails r ON r.rail_id = p.rail_id
WHERE p.run_id = 932 ORDER BY p.timestamp_ns LIMIT 50;

SELECT sample_start_ns, sample_end_ns, energy_uj, power_mw FROM gpu_samples WHERE run_id = 932 ORDER BY sample_start_ns;
```

Use these to test your own way of estimating the energy of short windows against the counters.
