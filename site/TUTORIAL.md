# GB10Bench SQL tutorial

GB10Bench measures the energy of AI goals on one NVIDIA GB10 machine. This tutorial teaches you to query that data yourself in 50 short lessons, from counting rows to reproducing the published results. Every query below was run in DuckDB against the published tables, and each lesson shows the result it gave.

## How to load the tables

1. In the browser playground the six tables are already loaded with DuckDB WASM (DuckDB compiled to run inside your web page), so you can paste any lesson and press Run.
2. In the DuckDB command line or in Python, open DuckDB in the folder that holds the six CSV files and run:

```sql
CREATE TABLE goals    AS SELECT * FROM read_csv_auto('goals.csv');
CREATE TABLE attempts AS SELECT * FROM read_csv_auto('attempts.csv');
CREATE TABLE rails    AS SELECT * FROM read_csv_auto('rails.csv');
CREATE TABLE checks   AS SELECT * FROM read_csv_auto('checks.csv');
CREATE TABLE phases   AS SELECT * FROM read_csv_auto('phases.csv');
CREATE TABLE trust    AS SELECT * FROM read_csv_auto('trust.csv');
```

3. In Python: `import duckdb; con = duckdb.connect()`, run the six lines above with `con.execute(...)`, then `con.execute(lesson_sql).fetchall()`.
4. Empty cells load as NULL (meaning no value). That is why the lessons write `coalesce(exclusion, '') = ''` to mean "kept": coalesce swaps a NULL for the empty string, so the test works whether the cell loads as NULL or as an empty string.

## Words used throughout

1. Goal: one task sent to one configuration. The goal is the unit of every result; its energy adds up all of its attempts.
2. Attempt: one try inside a goal. A goal that times out is retried, and the retries are charged to the goal.
3. Configuration: one model, on one engine (the serving software, vLLM or SGLang), with one workflow ('linear' is a single call, 'agentic' is an agent that plans, uses tools and answers).
4. EpG: energy per submitted goal, total energy divided by the number of goals.
5. EpCG: energy per completed goal, total energy divided by the number of completed goals.
6. EpSG: energy per successful goal, total energy of judged goals divided by the number of correct goals. Failed attempts and wrong answers are charged to the correct ones.
7. Kept Campaign goals: results normally use goals with experiment = 'Campaign' and an empty exclusion.
8. Fair comparison: use only tasks both sides ran, and count each task once by averaging its repeated goals first, because Mistral 7B ran tasks several times.
9. Joule (J): the unit of energy. One watt hour is 3600 J. Power in watts is joules per second.

## Table reference

1. **goals**(id, model, engine, workflow, task, category, experiment, completed, correct, exclusion, flag, chip_j, board_j, gpu_j, dcgm_j, cpu_j, seconds, tokens): one row per goal. experiment is 'Campaign', 'Pilot or calibration', 'Retries' or 'Rerun'. completed is 1 or 0. correct is 1, 0 or NULL (NULL means no fixed rule judged it). exclusion is empty when kept, else a reason ('excess_rail_samples', 'rail_gap_over_5s', 'server_unreachable', 'llama_cpp_before_fix'). flag is empty, 'CPU drift', 'Tool fault' or both. chip_j is the package counter energy over all attempts; board_j is the internal DC input rail; gpu_j is the firmware GPU counter; dcgm_j is the DCGM GPU reading; cpu_j is the CPU counters; seconds is task time over all attempts; tokens is output tokens.
2. **attempts**(goal_id, attempt, run_id, outcome, failure, seconds, chip_j, board_j, gpu_j, dcgm_j, cpu_j, cpu_p_j, cpu_e_j, idle_j): one row per attempt. outcome is 'success' or 'failure'; failure says why (for example 'timeout'). cpu_p_j and cpu_e_j are the performance and efficiency core counters; idle_j is the idle energy for the same time window.
3. **rails**(goal_id, attempt, run_id, rail, energy_j, samples): ten rails per attempt (dc_input, sys_total, soc_pkg, cpu_gpu, cpu_p, cpu_e, gpu, vcore, prereg, dla). samples is the number of rail samples, nominally 10 per second.
4. **checks**(goal_id, attempt, run_id, soc_pkg_vs_package_pct, rail_sum_vs_soc_pkg_pct, cpu_gpu_rail_vs_counters_pct, gpu_rail_vs_counter_pct, dcgm_vs_gpu_counter_pct, sys_total_minus_dc_input_w): signed percent differences between readings for each attempt, and one difference in watts.
5. **phases**(goal_id, attempt, run_id, phase, seconds, chip_j, gpu_j, cpu_p_j, cpu_e_j): planning, execution and synthesis for agent attempts.
6. **trust**(goal_id, run_id, seconds, diff_pct, flag): the absolute SOC_PKG rail versus package counter difference in percent for each attempt, and a flag for faulty records.

## Lessons that check the paper

1. Lesson 10: goal 1645 has two timeouts, then a success (exact).
2. Lesson 23: FP8 cuts chip EpSG by about 45% for Qwen3 4B on vLLM with an agent (reproduced, 45.4%).
3. Lesson 26: an agent costs about 3.6 to 5.1 times the chip EpSG of a single call (reproduced, 3.58 to 5.13).
4. Lesson 27: energy per output token is nearly the same for both workflows (same pattern, ratios 1.03 to 1.08).
5. Lesson 33: DCGM reads about 78 to 80% of the firmware GPU counter (reproduced, 78.5 to 80.2% by model).
6. Lesson 34: CPU_GPU + VCORE + PREREG sum about 1.8% above SOC_PKG (reproduced, 1.79%).
7. Lesson 35: board power is about 1.15 times chip power plus 24 W (reproduced, 1.15 and 24.1 W).
8. Lesson 37: the SOC_PKG versus package difference falls from about 7% under 0.5 s to about 0.07% at 16 s and longer (same pattern, 7.2% and 0.064%).


## Level 1: Getting started

### Lesson 1: Count the goals

**Question.** How many goals are in the dataset?

```sql
SELECT count(*) AS goals FROM goals;
```

**What it teaches.** count(*) counts rows, and each row of goals is one goal, the unit of everything on this site.

**Expected result.** 1 row. goals 1689.

### Lesson 2: Look at a few rows

**Question.** What does a goal row look like?

```sql
SELECT id, model, engine, workflow, task, completed, correct, chip_j, seconds
FROM goals
ORDER BY id
LIMIT 5;
```

**What it teaches.** SELECT picks columns, ORDER BY sorts, and LIMIT keeps the output short.

**Expected result.** 5 rows. columns (id, model, engine, workflow, task, completed, correct, chip_j, seconds): 111, Mistral 7B bf16, vLLM, linear, gsm8k_basic, 1, 1, 445, 4.82 | 112, Mistral 7B bf16, vLLM, agentic, gsm8k_basic, 1, 1, 3007, 31.52 | 113, Mistral 7B bf16, vLLM, linear, gsm8k_multi_step, 1, 1, 957, 10.11 | plus 2 more, last: 115, Mistral 7B bf16, vLLM, linear, logical_reasoning, 1, 1, 536, 5.71.

### Lesson 3: Goals per experiment

**Question.** How many goals belong to each experiment?

```sql
SELECT experiment, count(*) AS goals
FROM goals
GROUP BY experiment
ORDER BY goals DESC;
```

**What it teaches.** GROUP BY makes one output row per value, so count(*) becomes a count per experiment.

**Expected result.** 4 rows. columns (experiment, goals): Campaign, 1372 | Pilot or calibration, 223 | Retries, 54 | Rerun, 40.

### Lesson 4: Why goals are left out

**Question.** How many goals carry each exclusion reason?

```sql
SELECT coalesce(exclusion, '') AS exclusion, count(*) AS goals
FROM goals
GROUP BY ALL
ORDER BY goals DESC;
```

**What it teaches.** An empty cell loads as NULL (meaning no value), so coalesce(exclusion, '') turns it back into an empty string; an empty exclusion means the goal is kept.

**Expected result.** 5 rows. columns (exclusion, goals): (empty), 1655 | llama_cpp_before_fix, 16 | excess_rail_samples, 10 | plus 2 more, last: server_unreachable, 2.

### Lesson 5: Kept Campaign goals

**Question.** How many goals does a normal result use?

```sql
SELECT count(*) AS kept_campaign_goals
FROM goals
WHERE experiment = 'Campaign'
  AND coalesce(exclusion, '') = '';
```

**What it teaches.** WHERE filters rows; results use the Campaign goals whose exclusion is empty.

**Expected result.** 1 row. kept_campaign_goals 1361.

### Lesson 6: The configurations

**Question.** Which model, engine and workflow combinations were run, and how many kept goals does each have?

```sql
WITH kept AS (
  SELECT * FROM goals
  WHERE experiment = 'Campaign' AND coalesce(exclusion, '') = ''
)
SELECT model, engine, workflow, count(*) AS goals
FROM kept
GROUP BY ALL
ORDER BY model, engine, workflow;
```

**What it teaches.** A configuration is one model on one engine with one workflow; WITH names a reusable subquery (here called kept).

**Expected result.** 16 rows. columns (model, engine, workflow, goals): IBM Granite 3.3 8B bf16, vLLM, agentic, 56 | IBM Granite 3.3 8B bf16, vLLM, linear, 56 | Mistral 7B bf16, SGLang, agentic, 171 | plus 13 more, last: gpt-oss 20B MXFP4, vLLM, linear, 57.

### Lesson 7: Tasks and categories

**Question.** How many different tasks sit in each category of kept goals?

```sql
WITH kept AS (
  SELECT * FROM goals
  WHERE experiment = 'Campaign' AND coalesce(exclusion, '') = ''
)
SELECT category, count(DISTINCT task) AS tasks, count(*) AS goals
FROM kept
GROUP BY category
ORDER BY goals DESC;
```

**What it teaches.** count(DISTINCT task) counts each task name once, while count(*) counts every goal.

**Expected result.** 15 rows. columns (category, tasks, goals): orchestration, 8, 193 | reasoning, 7, 168 | coding, 6, 142 | plus 12 more, last: extraction, 2, 42.

### Lesson 8: Completed and correct

**Question.** How are kept goals split between completed, correct, wrong and not judged?

```sql
WITH kept AS (
  SELECT * FROM goals
  WHERE experiment = 'Campaign' AND coalesce(exclusion, '') = ''
)
SELECT completed,
       CASE WHEN correct IS NULL THEN 'not judged'
            WHEN correct = 1 THEN 'correct' ELSE 'wrong' END AS answer,
       count(*) AS goals
FROM kept
GROUP BY ALL
ORDER BY ALL;
```

**What it teaches.** correct is NULL when no fixed rule could judge the answer, so IS NULL must be tested on its own; CASE turns codes into words.

**Expected result.** 4 rows. columns (completed, answer, goals): 0, wrong, 49 | 1, correct, 538 | 1, not judged, 536 | 1, wrong, 238.

### Lesson 9: One goal

**Question.** What do we know about goal 1645?

```sql
SELECT id, model, engine, workflow, task, experiment, completed, correct,
       chip_j, board_j, seconds, tokens
FROM goals
WHERE id = 1645;
```

**What it teaches.** Filtering on id picks one goal; its energy columns already add up all of its attempts.

**Expected result.** 1 row. id 1645, model Mistral 7B bf16, engine vLLM, workflow agentic, task gsm8k_basic, experiment Retries, completed 1, correct 1, chip_j 6676, board_j 9757, seconds 85.06, tokens 1236.

### Lesson 10: The attempts inside one goal

**Question.** What happened in each attempt of goal 1645?

```sql
SELECT attempt, outcome, failure, round(seconds, 1) AS seconds,
       round(chip_j) AS chip_j,
       round(sum(chip_j) OVER ()) AS goal_chip_j
FROM attempts
WHERE goal_id = 1645
ORDER BY attempt;
```

**What it teaches.** A goal can need several attempts; sum(...) OVER () adds over all returned rows without collapsing them, and the total equals the goal's chip_j.

**Expected result.** Reproduces the paper exactly: goal 1645 has two timeouts, then a success. 3 rows. columns (attempt, outcome, failure, seconds, chip_j, goal_chip_j): 1, failure, timeout, 29, 2253, 6676 | 2, failure, timeout, 26, 2041, 6676 | 3, success, NULL, 30.1, 2382, 6676.


## Level 2: Energy per goal

### Lesson 11: Energy per submitted goal

**Question.** What is the average chip energy of a kept Campaign goal?

```sql
WITH kept AS (
  SELECT * FROM goals
  WHERE experiment = 'Campaign' AND coalesce(exclusion, '') = ''
)
SELECT count(*) AS goals,
       round(sum(chip_j)) AS total_chip_j,
       round(avg(chip_j)) AS epg_chip_j
FROM kept;
```

**What it teaches.** EpG (energy per submitted goal) is total energy divided by the number of goals sent, whatever their outcome; chip_j is the package counter energy in joules.

**Expected result.** 1 row. goals 1361, total_chip_j 11190941, epg_chip_j 8223.

### Lesson 12: EpG per configuration

**Question.** What is the chip EpG of each configuration?

```sql
WITH kept AS (
  SELECT * FROM goals
  WHERE experiment = 'Campaign' AND coalesce(exclusion, '') = ''
)
SELECT model, engine, workflow, count(*) AS goals,
       round(avg(chip_j)) AS epg_chip_j
FROM kept
GROUP BY ALL
ORDER BY epg_chip_j;
```

**What it teaches.** Grouping by the three configuration columns gives one EpG per configuration.

**Expected result.** 16 rows. columns (model, engine, workflow, goals, epg_chip_j): Qwen3 30B A3B 2507 FP8, vLLM, linear, 56, 647 | Qwen3 4B 2507 FP8, vLLM, linear, 57, 826 | gpt-oss 20B MXFP4, vLLM, linear, 57, 1099 | plus 13 more, last: Mistral Small 3.2 24B 2506 bf16, vLLM, agentic, 83, 49424.

### Lesson 13: Energy per completed goal

**Question.** How does EpCG compare with EpG for each configuration?

```sql
WITH kept AS (
  SELECT * FROM goals
  WHERE experiment = 'Campaign' AND coalesce(exclusion, '') = ''
)
SELECT model, engine, workflow,
       round(sum(chip_j) / count(*)) AS epg,
       round(sum(chip_j) / sum(completed)) AS epcg,
       round(sum(completed) / count(*), 3) AS completion_rate
FROM kept
GROUP BY ALL
ORDER BY workflow, epcg;
```

**What it teaches.** EpCG (energy per completed goal) charges the energy of goals that never finished to the ones that did, so it is never below EpG.

**Expected result.** 16 rows. columns (model, engine, workflow, epg, epcg, completion_rate): Qwen3 30B A3B 2507 FP8, vLLM, agentic, 4141, 4546, 0.911 | Qwen3 4B 2507 FP8, vLLM, agentic, 5005, 5383, 0.93 | gpt-oss 20B MXFP4, vLLM, agentic, 5873, 6317, 0.93 | plus 13 more, last: Mistral Small 3.2 24B 2506 bf16, vLLM, linear, 6294, 6294, 1.

### Lesson 14: Which goals are judged

**Question.** How many kept goals in each category have a fixed rule verdict?

```sql
WITH kept AS (
  SELECT * FROM goals
  WHERE experiment = 'Campaign' AND coalesce(exclusion, '') = ''
)
SELECT category, count(*) AS goals, count(correct) AS judged,
       sum(correct) AS correct
FROM kept
GROUP BY category
ORDER BY judged DESC;
```

**What it teaches.** count(correct) skips NULLs, so it counts judged goals only; some categories have no fixed rule and never count toward EpSG.

**Expected result.** 15 rows. columns (category, goals, judged, correct): reasoning, 168, 168, 116 | orchestration, 193, 146, 32 | qa, 118, 78, 78 | plus 12 more, last: multi_tool, 72, 0, NULL.

### Lesson 15: Energy per successful goal

**Question.** What is the chip EpSG of each configuration?

```sql
WITH kept AS (
  SELECT * FROM goals
  WHERE experiment = 'Campaign' AND coalesce(exclusion, '') = ''
)
SELECT model, engine, workflow,
       count(correct) AS judged,
       sum(correct) AS correct,
       round(sum(chip_j) FILTER (WHERE correct IS NOT NULL)
             / count(*) FILTER (WHERE correct = 1)) AS epsg_chip_j
FROM kept
GROUP BY ALL
ORDER BY epsg_chip_j;
```

**What it teaches.** EpSG = total energy of judged goals divided by the number of correct goals; FILTER (WHERE ...) restricts one aggregate to some rows, so wrong answers and failed attempts are charged to the correct ones.

**Expected result.** 16 rows. columns (model, engine, workflow, judged, correct, epsg_chip_j): Qwen3 30B A3B 2507 FP8, vLLM, linear, 33, 21, 776 | Qwen3 4B 2507 FP8, vLLM, linear, 34, 24, 956 | Qwen3 4B 2507 bf16, vLLM, linear, 34, 24, 1394 | plus 13 more, last: Mistral Small 3.2 24B 2506 bf16, vLLM, agentic, 53, 44, 32763.

### Lesson 16: EpG, EpCG and EpSG side by side

**Question.** On judged goals only, how much bigger is EpSG than EpG?

```sql
WITH kept AS (
  SELECT * FROM goals
  WHERE experiment = 'Campaign' AND coalesce(exclusion, '') = ''
)
SELECT model, engine, workflow,
       round(avg(chip_j)) AS epg,
       round(sum(chip_j) / sum(completed)) AS epcg,
       round(sum(chip_j) / sum(correct)) AS epsg,
       round(sum(chip_j) / sum(correct) / avg(chip_j), 2) AS epsg_over_epg
FROM kept
WHERE correct IS NOT NULL
GROUP BY ALL
ORDER BY epsg_over_epg DESC;
```

**What it teaches.** On the same goals EpSG divided by EpG equals one over the accuracy, so a less accurate configuration pays more per correct answer.

**Expected result.** 16 rows. columns (model, engine, workflow, epg, epcg, epsg, epsg_over_epg): Mistral 7B bf16, SGLang, linear, 1405, 1405, 2605, 1.85 | Mistral 7B bf16, vLLM, linear, 1483, 1483, 2610, 1.76 | Mistral 7B bf16, SGLang, agentic, 6041, 6847, 10102, 1.67 | plus 13 more, last: Mistral Small 3.2 24B 2506 bf16, vLLM, agentic, 27200, 28266, 32763, 1.2.

### Lesson 17: Board versus chip

**Question.** How much more energy does the board rail show than the chip counter?

```sql
WITH kept AS (
  SELECT * FROM goals
  WHERE experiment = 'Campaign' AND coalesce(exclusion, '') = ''
)
SELECT workflow,
       round(sum(chip_j)) AS chip_j,
       round(sum(board_j)) AS board_j,
       round(sum(board_j) / sum(chip_j), 3) AS board_over_chip
FROM kept
GROUP BY workflow;
```

**What it teaches.** board_j is the internal DC input rail (power entering the board), which includes the chip plus memory, regulators and fans, so it is always larger.

**Expected result.** 2 rows. columns (workflow, chip_j, board_j, board_over_chip): agentic, 9666615, 13782416, 1.43 | linear, 1524325, 2176696, 1.43.

### Lesson 18: Board EpSG

**Question.** What is the board EpSG of each configuration, next to the chip EpSG?

```sql
WITH kept AS (
  SELECT * FROM goals
  WHERE experiment = 'Campaign' AND coalesce(exclusion, '') = ''
)
SELECT model, engine, workflow,
       round(sum(chip_j) FILTER (WHERE correct IS NOT NULL)
             / count(*) FILTER (WHERE correct = 1)) AS epsg_chip,
       round(sum(board_j) FILTER (WHERE correct IS NOT NULL)
             / count(*) FILTER (WHERE correct = 1)) AS epsg_board
FROM kept
GROUP BY ALL
ORDER BY epsg_board;
```

**What it teaches.** The same EpSG formula works for any reading; just swap the energy column.

**Expected result.** 16 rows. columns (model, engine, workflow, epsg_chip, epsg_board): Qwen3 30B A3B 2507 FP8, vLLM, linear, 776, 1122 | Qwen3 4B 2507 FP8, vLLM, linear, 956, 1362 | Qwen3 4B 2507 bf16, vLLM, linear, 1394, 2021 | plus 13 more, last: Mistral Small 3.2 24B 2506 bf16, vLLM, agentic, 32763, 46980.

### Lesson 19: Average power

**Question.** What is the average chip and board power while goals run, per workflow?

```sql
WITH kept AS (
  SELECT * FROM goals
  WHERE experiment = 'Campaign' AND coalesce(exclusion, '') = ''
)
SELECT workflow,
       round(sum(chip_j) / sum(seconds), 1) AS chip_w,
       round(sum(board_j) / sum(seconds), 1) AS board_w,
       round(avg(seconds), 1) AS avg_seconds
FROM kept
GROUP BY workflow;
```

**What it teaches.** Power in watts is energy in joules divided by time in seconds; the agent costs more mostly because it runs longer, not because it draws more power.

**Expected result.** 2 rows. columns (workflow, chip_w, board_w, avg_seconds): agentic, 90, 128, 158 | linear, 87.2, 124, 25.7.

### Lesson 20: Friendlier units

**Question.** Which five configurations are cheapest per correct answer, in watt hours?

```sql
WITH kept AS (
  SELECT * FROM goals
  WHERE experiment = 'Campaign' AND coalesce(exclusion, '') = ''
)
SELECT model, engine, workflow,
       round(sum(chip_j) FILTER (WHERE correct IS NOT NULL)
             / count(*) FILTER (WHERE correct = 1) / 3600, 3) AS epsg_chip_wh
FROM kept
GROUP BY ALL
ORDER BY epsg_chip_wh
LIMIT 5;
```

**What it teaches.** One watt hour is 3600 joules; ORDER BY with LIMIT gives a top five.

**Expected result.** 5 rows. columns (model, engine, workflow, epsg_chip_wh): Qwen3 30B A3B 2507 FP8, vLLM, linear, 0.216 | Qwen3 4B 2507 FP8, vLLM, linear, 0.265 | Qwen3 4B 2507 bf16, vLLM, linear, 0.387 | plus 2 more, last: Mistral 7B bf16, SGLang, linear, 0.724.


## Level 3: Fair comparisons

### Lesson 21: Tasks per configuration

**Question.** How many goals and distinct tasks does each configuration have?

```sql
WITH kept AS (
  SELECT * FROM goals
  WHERE experiment = 'Campaign' AND coalesce(exclusion, '') = ''
)
SELECT model, engine, workflow, count(*) AS goals,
       count(DISTINCT task) AS tasks,
       round(count(*) / count(DISTINCT task), 2) AS goals_per_task
FROM kept
GROUP BY ALL
ORDER BY goals_per_task DESC;
```

**What it teaches.** Mistral 7B ran most tasks several times, so its raw averages lean toward whichever tasks it repeated.

**Expected result.** 16 rows. columns (model, engine, workflow, goals, tasks, goals_per_task): Mistral 7B bf16, SGLang, linear, 171, 56, 3.05 | Mistral 7B bf16, SGLang, agentic, 171, 56, 3.05 | Mistral 7B bf16, vLLM, linear, 145, 49, 2.96 | plus 13 more, last: gpt-oss 20B MXFP4, vLLM, linear, 57, 57, 1.

### Lesson 22: Tasks both sides ran

**Question.** How many judged tasks did both Qwen3 4B FP8 and Qwen3 4B bf16 run in the agent workflow?

```sql
WITH kept AS (
  SELECT * FROM goals
  WHERE experiment = 'Campaign' AND coalesce(exclusion, '') = ''
),
pair AS (
  SELECT * FROM kept
  WHERE model IN ('Qwen3 4B 2507 FP8', 'Qwen3 4B 2507 bf16')
    AND workflow = 'agentic' AND correct IS NOT NULL
)
SELECT count(*) AS matched_tasks
FROM (SELECT task FROM pair GROUP BY task HAVING count(DISTINCT model) = 2);
```

**What it teaches.** HAVING filters groups after GROUP BY; keeping tasks with two distinct models leaves only tasks both sides ran.

**Expected result.** 1 row. matched_tasks 34.

### Lesson 23: The precision lever

**Question.** On matched tasks, how much does FP8 cut chip EpSG for Qwen3 4B on vLLM with an agent?

```sql
WITH kept AS (
  SELECT * FROM goals
  WHERE experiment = 'Campaign' AND coalesce(exclusion, '') = ''
),
pair AS (
  SELECT * FROM kept
  WHERE model IN ('Qwen3 4B 2507 FP8', 'Qwen3 4B 2507 bf16')
    AND engine = 'vLLM' AND workflow = 'agentic' AND correct IS NOT NULL
),
matched AS (SELECT task FROM pair GROUP BY task HAVING count(DISTINCT model) = 2),
per_task AS (
  SELECT model, task, avg(chip_j) AS e, avg(correct) AS acc
  FROM pair WHERE task IN (SELECT task FROM matched)
  GROUP BY ALL
),
side AS (SELECT model, count(*) AS tasks, sum(e) / sum(acc) AS epsg FROM per_task GROUP BY model)
SELECT model, tasks, round(epsg) AS epsg_chip_j,
       round(100 * (1 - epsg / max(epsg) OVER ()), 1) AS pct_below_bf16
FROM side
ORDER BY model;
```

**What it teaches.** Precision is how many bits store each model weight; FP8 uses 8 bits instead of 16 (bf16), and each task is averaged first so it counts once.

**Expected result.** Reproduces the paper: FP8 is about 45% below bf16. 2 rows. columns (model, tasks, epsg_chip_j, pct_below_bf16): Qwen3 4B 2507 FP8, 34, 3423, 45.4 | Qwen3 4B 2507 bf16, 34, 6273, 0.

### Lesson 24: Why each task counts once

**Question.** For Mistral 7B on vLLM with an agent, how does task weighting change EpSG?

```sql
WITH kept AS (
  SELECT * FROM goals
  WHERE experiment = 'Campaign' AND coalesce(exclusion, '') = ''
),
m AS (
  SELECT * FROM kept
  WHERE model = 'Mistral 7B bf16' AND engine = 'vLLM'
    AND workflow = 'agentic' AND correct IS NOT NULL
),
per_task AS (SELECT task, avg(chip_j) AS e, avg(correct) AS acc FROM m GROUP BY task)
SELECT (SELECT round(sum(chip_j) / sum(correct)) FROM m) AS epsg_raw,
       round(sum(e) / sum(acc)) AS epsg_task_weighted,
       count(*) AS tasks,
       (SELECT count(*) FROM m) AS goals
FROM per_task;
```

**What it teaches.** Task weighting averages the repeated goals of a task first, so a task run five times weighs the same as a task run once.

**Expected result.** 1 row. epsg_raw 10242, epsg_task_weighted 10935, tasks 31, goals 91.

### Lesson 25: The engine lever

**Question.** On matched tasks, is SGLang or vLLM cheaper per correct answer for Mistral 7B?

```sql
WITH kept AS (
  SELECT * FROM goals
  WHERE experiment = 'Campaign' AND coalesce(exclusion, '') = ''
),
m AS (
  SELECT * FROM kept
  WHERE model = 'Mistral 7B bf16' AND correct IS NOT NULL
),
matched AS (
  SELECT workflow, task FROM m GROUP BY ALL HAVING count(DISTINCT engine) = 2
),
per_task AS (
  SELECT workflow, engine, task, avg(chip_j) AS e, avg(correct) AS acc
  FROM m JOIN matched USING (workflow, task)
  GROUP BY ALL
)
SELECT workflow, engine, count(*) AS tasks,
       round(sum(e) / sum(acc)) AS epsg_chip_j,
       round(avg(acc), 3) AS accuracy
FROM per_task
GROUP BY ALL
ORDER BY workflow, engine;
```

**What it teaches.** An engine is the serving software (vLLM or SGLang); joining on the matched list keeps the comparison fair.

**Expected result.** 4 rows. columns (workflow, engine, tasks, epsg_chip_j, accuracy): agentic, SGLang, 31, 9386, 0.634 | agentic, vLLM, 31, 10935, 0.618 | linear, SGLang, 30, 2499, 0.567 | linear, vLLM, 30, 2590, 0.567.

### Lesson 26: The workflow lever

**Question.** How many times more chip EpSG does an agent cost than a single call in each configuration?

```sql
WITH kept AS (
  SELECT * FROM goals
  WHERE experiment = 'Campaign' AND coalesce(exclusion, '') = ''
),
cfg AS (
  SELECT model, engine, workflow,
         sum(chip_j) FILTER (WHERE correct IS NOT NULL)
           / count(*) FILTER (WHERE correct = 1) AS epsg
  FROM kept GROUP BY ALL
)
SELECT a.model, a.engine,
       round(l.epsg) AS single_call_epsg,
       round(a.epsg) AS agent_epsg,
       round(a.epsg / l.epsg, 2) AS agent_over_single
FROM cfg a JOIN cfg l USING (model, engine)
WHERE a.workflow = 'agentic' AND l.workflow = 'linear'
ORDER BY agent_over_single;
```

**What it teaches.** A self join puts the agent and single call rows of the same model and engine side by side.

**Expected result.** Reproduces the paper's range: about 3.6 to 5.1 times. 8 rows. columns (model, engine, single_call_epsg, agent_epsg, agent_over_single): Qwen3 4B 2507 FP8, vLLM, 956, 3423, 3.58 | Mistral 7B bf16, SGLang, 2605, 10102, 3.88 | Mistral 7B bf16, vLLM, 2610, 10242, 3.92 | plus 5 more, last: gpt-oss 20B MXFP4, vLLM, 1414, 7253, 5.13.

### Lesson 27: Energy per output token

**Question.** Is energy per output token different between an agent and a single call?

```sql
WITH kept AS (
  SELECT * FROM goals
  WHERE experiment = 'Campaign' AND coalesce(exclusion, '') = ''
),
cfg AS (
  SELECT model, engine, workflow, sum(chip_j) / sum(tokens) AS j_per_token
  FROM kept WHERE tokens > 0 GROUP BY ALL
)
SELECT a.model, a.engine,
       round(l.j_per_token, 2) AS single_call_j_per_token,
       round(a.j_per_token, 2) AS agent_j_per_token,
       round(a.j_per_token / l.j_per_token, 2) AS ratio
FROM cfg a JOIN cfg l USING (model, engine)
WHERE a.workflow = 'agentic' AND l.workflow = 'linear'
ORDER BY ratio;
```

**What it teaches.** An output token is one word piece the model writes; the agent writes many more tokens, but each costs about the same.

**Expected result.** Shows the paper's pattern: agent energy per token is within about 3 to 8% of the single call. 8 rows. columns (model, engine, single_call_j_per_token, agent_j_per_token, ratio): Mistral Small 3.2 24B 2506 bf16, vLLM, 17.15, 17.74, 1.03 | Mistral 7B bf16, vLLM, 6.06, 6.33, 1.04 | Qwen3 4B 2507 FP8, vLLM, 2.12, 2.21, 1.04 | plus 5 more, last: IBM Granite 3.3 8B bf16, vLLM, 7.17, 7.73, 1.08.

### Lesson 28: Success rates

**Question.** What are the completion rate and accuracy of each configuration?

```sql
WITH kept AS (
  SELECT * FROM goals
  WHERE experiment = 'Campaign' AND coalesce(exclusion, '') = ''
)
SELECT model, engine, workflow,
       round(avg(completed), 3) AS completion_rate,
       round(avg(correct), 3) AS accuracy,
       count(correct) AS judged
FROM kept
GROUP BY ALL
ORDER BY accuracy DESC;
```

**What it teaches.** avg of a 1/0 column is a rate; avg(correct) ignores NULLs, so accuracy is over judged goals only.

**Expected result.** 16 rows. columns (model, engine, workflow, completion_rate, accuracy, judged): Mistral Small 3.2 24B 2506 bf16, vLLM, agentic, 0.976, 0.83, 53 | Qwen3 4B 2507 FP8, vLLM, agentic, 0.93, 0.824, 34 | Qwen3 4B 2507 bf16, vLLM, agentic, 0.929, 0.794, 34 | plus 13 more, last: Mistral 7B bf16, SGLang, linear, 1, 0.539, 102.

### Lesson 29: All models on common ground

**Question.** On tasks every single call configuration ran and judged, which is cheapest per correct answer?

```sql
WITH kept AS (
  SELECT * FROM goals
  WHERE experiment = 'Campaign' AND coalesce(exclusion, '') = ''
),
s AS (SELECT * FROM kept WHERE workflow = 'linear' AND correct IS NOT NULL),
common AS (
  SELECT task FROM s GROUP BY task
  HAVING count(DISTINCT model || engine) = (SELECT count(DISTINCT model || engine) FROM s)
),
per_task AS (
  SELECT model, engine, task, avg(chip_j) AS e, avg(correct) AS acc
  FROM s WHERE task IN (SELECT task FROM common) GROUP BY ALL
)
SELECT model, engine, count(*) AS tasks,
       round(sum(e) / sum(acc)) AS epsg_chip_j,
       round(avg(acc), 3) AS accuracy
FROM per_task
GROUP BY ALL
ORDER BY epsg_chip_j;
```

**What it teaches.** The || operator joins text, so model || engine names a configuration; requiring every configuration keeps only tasks all of them ran.

**Expected result.** 8 rows. columns (model, engine, tasks, epsg_chip_j, accuracy): Qwen3 30B A3B 2507 FP8, vLLM, 28, 760, 0.643 | Qwen3 4B 2507 FP8, vLLM, 28, 934, 0.714 | gpt-oss 20B MXFP4, vLLM, 28, 1352, 0.679 | plus 5 more, last: Mistral Small 3.2 24B 2506 bf16, vLLM, 28, 7459, 0.679.

### Lesson 30: The model size lever

**Question.** On matched tasks, how does Qwen3 30B A3B compare with Qwen3 4B, both FP8 on vLLM?

```sql
WITH kept AS (
  SELECT * FROM goals
  WHERE experiment = 'Campaign' AND coalesce(exclusion, '') = ''
),
q AS (
  SELECT * FROM kept
  WHERE model IN ('Qwen3 4B 2507 FP8', 'Qwen3 30B A3B 2507 FP8')
    AND engine = 'vLLM' AND correct IS NOT NULL
),
matched AS (SELECT workflow, task FROM q GROUP BY ALL HAVING count(DISTINCT model) = 2),
per_task AS (
  SELECT workflow, model, task, avg(chip_j) AS e, avg(correct) AS acc, avg(seconds) AS s
  FROM q JOIN matched USING (workflow, task)
  GROUP BY ALL
)
SELECT workflow, model, count(*) AS tasks,
       round(sum(e) / sum(acc)) AS epsg_chip_j,
       round(avg(acc), 3) AS accuracy,
       round(avg(s), 1) AS avg_seconds
FROM per_task
GROUP BY ALL
ORDER BY workflow, model;
```

**What it teaches.** 30B A3B is a mixture of experts model: it holds 30 billion weights but uses only about 3 billion for each token, so a bigger model is not automatically dearer.

**Expected result.** 4 rows. columns (workflow, model, tasks, epsg_chip_j, accuracy, avg_seconds): agentic, Qwen3 30B A3B 2507 FP8, 33, 3437, 0.697, 30.5 | agentic, Qwen3 4B 2507 FP8, 33, 3436, 0.818, 32 | linear, Qwen3 30B A3B 2507 FP8, 33, 776, 0.636, 6.3 | linear, Qwen3 4B 2507 FP8, 33, 990, 0.697, 7.9.


## Level 4: The fifteen readings

### Lesson 31: The ten rails of one attempt

**Question.** What do the ten rails read for the successful attempt of goal 1645?

```sql
SELECT rail, round(energy_j, 1) AS energy_j, samples
FROM rails
WHERE goal_id = 1645 AND attempt = 3
ORDER BY energy_j DESC;
```

**What it teaches.** A rail is one measured power line on the board; the fifteen readings are these ten rails plus five counters (package, GPU firmware, DCGM, CPU performance cores, CPU efficiency cores).

**Expected result.** 10 rows. columns (rail, energy_j, samples): sys_total, 3500, 301 | dc_input, 3485, 301 | soc_pkg, 2385, 301 | plus 7 more, last: cpu_e, 0.5, 301.

### Lesson 32: Rail sampling rate

**Question.** How many rail samples per second did each attempt get?

```sql
SELECT round(r.samples / a.seconds) AS samples_per_s, count(*) AS attempts
FROM rails r
JOIN attempts a USING (goal_id, attempt, run_id)
WHERE r.rail = 'soc_pkg' AND a.seconds >= 1
GROUP BY ALL
ORDER BY attempts DESC
LIMIT 10;
```

**What it teaches.** JOIN USING matches rows on the named key columns; nominally a rail gives 10 samples per second.

**Expected result.** 9 rows. columns (samples_per_s, attempts): 10, 1688 | 20, 5 | 11, 5 | plus 6 more, last: 69, 1.

### Lesson 33: The checks at a glance

**Question.** What is the typical value of each cross check?

```sql
SELECT round(median(soc_pkg_vs_package_pct), 3) AS soc_pkg_vs_package,
       round(median(rail_sum_vs_soc_pkg_pct), 2) AS rail_sum_vs_soc_pkg,
       round(median(cpu_gpu_rail_vs_counters_pct), 2) AS cpu_gpu_rail_vs_counters,
       round(median(gpu_rail_vs_counter_pct), 2) AS gpu_rail_vs_counter,
       round(median(dcgm_vs_gpu_counter_pct), 1) AS dcgm_vs_gpu_counter,
       round(median(sys_total_minus_dc_input_w), 2) AS sys_total_minus_dc_input_w
FROM checks;
```

**What it teaches.** median is the middle value, which is not pulled around by a few extreme records; each check is a signed percent difference between two readings.

**Expected result.** 1 row. soc_pkg_vs_package -0.02, rail_sum_vs_soc_pkg 1.79, cpu_gpu_rail_vs_counters -0.27, gpu_rail_vs_counter -0.44, dcgm_vs_gpu_counter -20.6, sys_total_minus_dc_input_w 0.5.

### Lesson 34: DCGM versus the firmware counter

**Question.** What share of the firmware GPU counter does DCGM report, per model?

```sql
WITH kept AS (
  SELECT * FROM goals
  WHERE experiment = 'Campaign' AND coalesce(exclusion, '') = ''
)
SELECT model,
       round(100 * sum(dcgm_j) / sum(gpu_j), 1) AS dcgm_pct_of_gpu,
       round(100 * median(dcgm_j / gpu_j), 1) AS median_pct
FROM kept
GROUP BY model
ORDER BY dcgm_pct_of_gpu;
```

**What it teaches.** DCGM is NVIDIA's data center GPU monitoring tool; it reads well below the firmware GPU counter on this machine.

**Expected result.** Reproduces the paper: DCGM reads about 78 to 80% of the firmware GPU counter. 7 rows. columns (model, dcgm_pct_of_gpu, median_pct): IBM Granite 3.3 8B bf16, 78.5, 78.4 | Qwen3 4B 2507 FP8, 78.8, 78.7 | Mistral 7B bf16, 79.3, 79.4 | plus 4 more, last: gpt-oss 20B MXFP4, 80.2, 80.6.

### Lesson 35: Three rails versus SOC_PKG

**Question.** By how much do CPU_GPU + VCORE + PREREG exceed the SOC_PKG rail?

```sql
WITH w AS (
  SELECT goal_id, attempt,
         sum(energy_j) FILTER (WHERE rail IN ('cpu_gpu', 'vcore', 'prereg')) AS three,
         sum(energy_j) FILTER (WHERE rail = 'soc_pkg') AS soc_pkg
  FROM rails
  GROUP BY ALL
)
SELECT count(*) AS attempts,
       round(median(100 * (three / soc_pkg - 1)), 2) AS median_pct_above,
       round(100 * (sum(three) / sum(soc_pkg) - 1), 2) AS pooled_pct_above,
       (SELECT round(median(rail_sum_vs_soc_pkg_pct), 2) FROM checks) AS checks_column
FROM w;
```

**What it teaches.** FILTER inside sum turns long rows (one per rail) into wide columns; the result matches the ready made check column.

**Expected result.** Reproduces the paper: the three rails sum about 1.8% above SOC_PKG. 1 row. attempts 1752, median_pct_above 1.79, pooled_pct_above 1.78, checks_column 1.79.

### Lesson 36: Board power as a line

**Question.** What straight line links board power to chip power on long, clean attempts?

```sql
SELECT count(*) AS attempts,
       round(regr_slope(a.board_j / a.seconds, a.chip_j / a.seconds), 3) AS slope,
       round(regr_intercept(a.board_j / a.seconds, a.chip_j / a.seconds), 1) AS intercept_w,
       round(regr_r2(a.board_j / a.seconds, a.chip_j / a.seconds), 3) AS r2
FROM attempts a
JOIN trust t USING (goal_id, run_id)
WHERE t.flag IS NULL AND a.seconds >= 16;
```

**What it teaches.** regr_slope and regr_intercept fit the line y = slope times x + intercept by least squares; r2 near 1 means the line explains almost all the spread.

**Expected result.** Reproduces the paper: board power is about 1.15 times chip power plus 24 W. 1 row. attempts 1204, slope 1.15, intercept_w 24.1, r2 0.994.

### Lesson 37: Short windows disagree

**Question.** How does the SOC_PKG versus package difference change with attempt length?

```sql
SELECT CASE WHEN seconds < 0.5 THEN '1: under 0.5 s'
            WHEN seconds < 1 THEN '2: 0.5 to 1 s'
            WHEN seconds < 2 THEN '3: 1 to 2 s'
            WHEN seconds < 4 THEN '4: 2 to 4 s'
            WHEN seconds < 8 THEN '5: 4 to 8 s'
            WHEN seconds < 16 THEN '6: 8 to 16 s'
            ELSE '7: 16 s and longer' END AS time_window,
       count(*) AS attempts,
       round(median(diff_pct), 3) AS median_diff_pct
FROM trust
WHERE flag IS NULL
GROUP BY ALL
ORDER BY time_window;
```

**What it teaches.** diff_pct is the absolute gap between the SOC_PKG rail and the package counter; short windows hold few samples, so the two readings agree less.

**Expected result.** Reproduces the paper's pattern: about 7.2% under 0.5 s falling to about 0.06% at 16 s and longer (paper: about 7% and 0.07%). 7 rows. columns (time_window, attempts, median_diff_pct): 1: under 0.5 s, 25, 7.2 | 2: 0.5 to 1 s, 17, 2.43 | 3: 1 to 2 s, 32, 1.71 | plus 4 more, last: 7: 16 s and longer, 1204, 0.064.

### Lesson 38: Faulty records

**Question.** Which trust flags mark faulty records, and do they match the goal exclusions?

```sql
SELECT coalesce(t.flag, '') AS trust_flag,
       coalesce(g.exclusion, '') AS goal_exclusion,
       count(*) AS attempts
FROM trust t
JOIN goals g ON g.id = t.goal_id
GROUP BY ALL
ORDER BY attempts DESC;
```

**What it teaches.** JOIN ON links rows with a condition you write; every flagged attempt belongs to an excluded goal, which is why exclusions exist.

**Expected result.** 5 rows. columns (trust_flag, goal_exclusion, attempts): (empty), (empty), 1718 | llama_cpp_before_fix, llama_cpp_before_fix, 16 | excess_rail_samples, excess_rail_samples, 10 | plus 2 more, last: server_unreachable, server_unreachable, 2.

### Lesson 39: Performance versus efficiency cores

**Question.** What share of CPU energy goes to performance cores versus efficiency cores?

```sql
SELECT g.workflow,
       round(100 * sum(a.cpu_p_j) / sum(a.cpu_j), 1) AS cpu_p_pct,
       round(100 * sum(a.cpu_e_j) / sum(a.cpu_j), 1) AS cpu_e_pct,
       round(100 * sum(a.cpu_j) / sum(a.chip_j), 1) AS cpu_pct_of_chip
FROM attempts a
JOIN goals g ON g.id = a.goal_id
WHERE g.experiment = 'Campaign' AND coalesce(g.exclusion, '') = ''
  AND a.cpu_p_j IS NOT NULL
GROUP BY g.workflow;
```

**What it teaches.** The GB10 CPU has fast performance (P) cores and frugal efficiency (E) cores; the CPU is a small part of chip energy, and P cores do most of it.

**Expected result.** 2 rows. columns (workflow, cpu_p_pct, cpu_e_pct, cpu_pct_of_chip): agentic, 92.7, 7.3, 11 | linear, 92.7, 7.3, 11.

### Lesson 40: Agent phases

**Question.** How is agent chip energy split between planning, execution and synthesis?

```sql
SELECT phase,
       count(*) AS rows,
       round(sum(seconds)) AS seconds,
       round(100 * sum(chip_j) / sum(sum(chip_j)) OVER (), 1) AS pct_of_chip
FROM phases
GROUP BY phase
ORDER BY pct_of_chip DESC;
```

**What it teaches.** An agent plans, executes tool steps, then writes a final answer (synthesis); sum(sum(...)) OVER () divides each group by the grand total.

**Expected result.** 3 rows. columns (phase, rows, seconds, pct_of_chip): execution, 2780, 120285, 74.4 | synthesis, 881, 24526, 15.6 | planning, 881, 16706, 10.1.


## Level 5: Verify and explore

### Lesson 41: Retries are charged to the goal

**Question.** How much energy did failed attempts use, in each experiment?

```sql
SELECT g.experiment,
       count(*) AS attempts,
       count(*) FILTER (WHERE a.outcome = 'failure') AS failed,
       round(100 * sum(a.chip_j) FILTER (WHERE a.outcome = 'failure') / sum(a.chip_j), 1) AS pct_energy_failed
FROM attempts a
JOIN goals g ON g.id = a.goal_id
GROUP BY g.experiment
ORDER BY pct_energy_failed DESC;
```

**What it teaches.** Failed attempts still burn energy; because goal energy sums all attempts, EpSG pays for them.

**Expected result.** 4 rows. columns (experiment, attempts, failed, pct_energy_failed): Retries, 117, 66, 68.7 | Rerun, 40, 2, 3.7 | Pilot or calibration, 223, 24, 2 | Campaign, 1372, 51, 1.6.

### Lesson 42: Does the reading change the ranking?

**Question.** Do configurations rank the same by chip EpSG and by board EpSG?

```sql
WITH kept AS (
  SELECT * FROM goals
  WHERE experiment = 'Campaign' AND coalesce(exclusion, '') = ''
),
cfg AS (
  SELECT model, engine, workflow,
         sum(chip_j) FILTER (WHERE correct IS NOT NULL) / count(*) FILTER (WHERE correct = 1) AS chip,
         sum(board_j) FILTER (WHERE correct IS NOT NULL) / count(*) FILTER (WHERE correct = 1) AS board
  FROM kept GROUP BY ALL
)
SELECT model, engine, workflow,
       rank() OVER (ORDER BY chip) AS chip_rank,
       rank() OVER (ORDER BY board) AS board_rank
FROM cfg
ORDER BY chip_rank;
```

**What it teaches.** rank() OVER (ORDER BY ...) numbers rows from cheapest to dearest; comparing two ranks shows if the choice of reading matters.

**Expected result.** 16 rows. columns (model, engine, workflow, chip_rank, board_rank): Qwen3 30B A3B 2507 FP8, vLLM, linear, 1, 1 | Qwen3 4B 2507 FP8, vLLM, linear, 2, 2 | Qwen3 4B 2507 bf16, vLLM, linear, 3, 3 | plus 13 more, last: Mistral Small 3.2 24B 2506 bf16, vLLM, agentic, 16, 16.

### Lesson 43: Find outliers by board over chip

**Question.** Which attempts have the largest board to chip energy ratio?

```sql
SELECT a.goal_id, g.model, g.experiment, coalesce(g.exclusion, '') AS exclusion,
       round(a.chip_j) AS chip_j, round(a.board_j) AS board_j,
       round(a.board_j / a.chip_j, 2) AS board_over_chip,
       round(r.samples / a.seconds) AS samples_per_s
FROM attempts a
JOIN goals g ON g.id = a.goal_id
JOIN rails r ON r.goal_id = a.goal_id AND r.attempt = a.attempt AND r.rail = 'dc_input'
WHERE a.chip_j > 0
ORDER BY board_over_chip DESC
LIMIT 8;
```

**What it teaches.** Sorting by a ratio surfaces broken records: the top attempts read about seven times too much on the board because their rail logged far more than 10 samples per second, and their goals are already excluded.

**Expected result.** 8 rows. columns (goal_id, model, experiment, exclusion, chip_j, board_j, board_over_chip, samples_per_s): 139, Mistral 7B bf16, Campaign, excess_rail_samples, 2196, 21975, 10.01, 70 | 339, Mistral 7B bf16, Campaign, excess_rail_samples, 2012, 20040, 9.96, 68 | 239, Mistral 7B bf16, Campaign, excess_rail_samples, 1629, 15719, 9.65, 69 | plus 5 more, last: 1421, Qwen3 30B A3B 2507 FP8, Pilot or calibration, excess_rail_samples, 229, 664, 2.9, 20.

### Lesson 44: Outliers inside a configuration

**Question.** Which kept goals are furthest above their configuration's typical energy for the same task?

```sql
WITH kept AS (
  SELECT * FROM goals
  WHERE experiment = 'Campaign' AND coalesce(exclusion, '') = ''
),
z AS (
  SELECT id, model, engine, workflow, task, chip_j,
         (chip_j - avg(chip_j) OVER w) / nullif(stddev_samp(chip_j) OVER w, 0) AS z_score
  FROM kept
  WINDOW w AS (PARTITION BY model, engine, workflow)
)
SELECT id, model, engine, workflow, task, round(chip_j) AS chip_j, round(z_score, 1) AS z_score
FROM z
ORDER BY z_score DESC
LIMIT 10;
```

**What it teaches.** A z score is how many standard deviations (typical spreads) a value sits above its group average; PARTITION BY computes the average per configuration.

**Expected result.** 10 rows. columns (id, model, engine, workflow, task, chip_j, z_score): 307, Mistral 7B bf16, vLLM, linear, multi_query_synthesis, 7502, 3.6 | 178, Mistral 7B bf16, vLLM, agentic, experiment_planning, 45978, 3.5 | 720, Mistral 7B bf16, SGLang, agentic, experiment_planning, 40687, 3.4 | plus 7 more, last: 496, Mistral 7B bf16, SGLang, agentic, experiment_planning, 36968, 2.9.

### Lesson 45: Do wrong answers cost more?

**Question.** Is a wrong answer cheaper or dearer than a correct one?

```sql
WITH kept AS (
  SELECT * FROM goals
  WHERE experiment = 'Campaign' AND coalesce(exclusion, '') = ''
)
SELECT workflow,
       CASE WHEN correct = 1 THEN 'correct' ELSE 'wrong' END AS answer,
       count(*) AS goals,
       round(avg(chip_j)) AS avg_chip_j,
       round(median(chip_j)) AS median_chip_j,
       round(avg(seconds), 1) AS avg_seconds
FROM kept
WHERE correct IS NOT NULL
GROUP BY ALL
ORDER BY workflow, answer;
```

**What it teaches.** Comparing groups with both avg and median shows whether a few long runs drive the difference.

**Expected result.** 4 rows. columns (workflow, answer, goals, avg_chip_j, median_chip_j, avg_seconds): agentic, correct, 285, 8338, 3747, 93.4 | agentic, wrong, 129, 8184, 4884, 91.3 | linear, correct, 253, 952, 463, 10.9 | linear, wrong, 158, 2753, 1839, 32.1.

### Lesson 46: Idle energy

**Question.** How large is the idle energy of each attempt window compared with the board and chip?

```sql
SELECT g.workflow,
       round(sum(a.idle_j) / sum(a.seconds), 1) AS idle_w,
       round(sum(a.board_j) / sum(a.seconds), 1) AS board_w,
       round(sum(a.chip_j) / sum(a.seconds), 1) AS chip_w,
       round(100 * sum(a.idle_j) / sum(a.board_j), 1) AS idle_pct_of_board
FROM attempts a
JOIN goals g ON g.id = a.goal_id
WHERE g.experiment = 'Campaign' AND coalesce(g.exclusion, '') = ''
GROUP BY g.workflow;
```

**What it teaches.** idle_j is what the machine would have used doing nothing for the same time; subtracting it leaves the energy the work itself added.

**Expected result.** 2 rows. columns (workflow, idle_w, board_w, chip_w, idle_pct_of_board): agentic, 29.6, 128, 90, 23.1 | linear, 29.9, 124, 87.2, 24.

### Lesson 47: Energy per token by model

**Question.** Which model writes output tokens most cheaply in a single call?

```sql
WITH kept AS (
  SELECT * FROM goals
  WHERE experiment = 'Campaign' AND coalesce(exclusion, '') = ''
)
SELECT model, engine,
       round(sum(chip_j) / sum(tokens), 2) AS chip_j_per_token,
       round(sum(tokens) / sum(seconds), 1) AS tokens_per_s
FROM kept
WHERE workflow = 'linear' AND tokens > 0
GROUP BY ALL
ORDER BY chip_j_per_token;
```

**What it teaches.** Energy per token mixes model size, precision and speed; faster token output usually means fewer joules per token.

**Expected result.** 8 rows. columns (model, engine, chip_j_per_token, tokens_per_s): Qwen3 30B A3B 2507 FP8, vLLM, 1.42, 53.5 | gpt-oss 20B MXFP4, vLLM, 1.74, 46.3 | Qwen3 4B 2507 FP8, vLLM, 2.12, 41.3 | plus 5 more, last: Mistral Small 3.2 24B 2506 bf16, vLLM, 17.15, 5.1.

### Lesson 48: Running totals across attempts

**Question.** For goals with retries, how does energy build up attempt by attempt?

```sql
SELECT goal_id, attempt, outcome, coalesce(failure, '') AS failure,
       round(chip_j) AS chip_j,
       round(sum(chip_j) OVER (PARTITION BY goal_id ORDER BY attempt)) AS running_chip_j,
       round(chip_j - lag(chip_j) OVER (PARTITION BY goal_id ORDER BY attempt)) AS change_from_previous
FROM attempts
WHERE goal_id IN (SELECT goal_id FROM attempts GROUP BY goal_id HAVING count(*) > 1)
ORDER BY goal_id, attempt
LIMIT 30;
```

**What it teaches.** A window with ORDER BY makes a running total, and lag() reads the previous row in the same goal.

**Expected result.** 30 rows. columns (goal_id, attempt, outcome, failure, chip_j, running_chip_j, change_from_previous): 1627, 1, failure, timeout, 2817, 2817, NULL | 1627, 2, success, (empty), 2995, 5813, 178 | 1629, 1, failure, timeout, 4372, 4372, NULL | plus 27 more, last: 1649, 2, failure, timeout, 4188, 9338, -962.

### Lesson 49: The dearest task of each configuration

**Question.** Which task has the highest average chip energy in each configuration?

```sql
WITH kept AS (
  SELECT * FROM goals
  WHERE experiment = 'Campaign' AND coalesce(exclusion, '') = ''
),
t AS (
  SELECT model, engine, workflow, task, avg(chip_j) AS avg_chip_j
  FROM kept GROUP BY ALL
)
SELECT model, engine, workflow, task, round(avg_chip_j) AS avg_chip_j
FROM t
QUALIFY row_number() OVER (PARTITION BY model, engine, workflow ORDER BY avg_chip_j DESC) = 1
ORDER BY avg_chip_j DESC;
```

**What it teaches.** QUALIFY filters on a window result, the way HAVING filters on a GROUP BY result; row_number() = 1 keeps the top row per group.

**Expected result.** 16 rows. columns (model, engine, workflow, task, avg_chip_j): Mistral Small 3.2 24B 2506 bf16, vLLM, agentic, literature_synthesis, 160914 | IBM Granite 3.3 8B bf16, vLLM, agentic, experiment_planning, 46140 | Mistral 7B bf16, vLLM, agentic, experiment_planning, 45978 | plus 13 more, last: Qwen3 30B A3B 2507 FP8, vLLM, linear, tg_deep_chain_4, 1851.

### Lesson 50: Your own analysis

**Question.** Which judged categories make the agent most expensive relative to a single call?

```sql
-- Change the category filter, the energy column or the grouping to explore.
WITH kept AS (
  SELECT * FROM goals
  WHERE experiment = 'Campaign' AND coalesce(exclusion, '') = ''
),
c AS (
  SELECT category, workflow,
         sum(chip_j) / nullif(sum(correct), 0) AS epsg,
         count(*) AS goals
  FROM kept
  WHERE correct IS NOT NULL
  GROUP BY ALL
)
SELECT a.category, a.goals AS agent_goals,
       round(l.epsg) AS single_call_epsg,
       round(a.epsg) AS agent_epsg,
       round(a.epsg / l.epsg, 2) AS agent_over_single
FROM c a JOIN c l USING (category)
WHERE a.workflow = 'agentic' AND l.workflow = 'linear'
ORDER BY agent_over_single DESC;
```

**What it teaches.** nullif(x, 0) turns a zero into NULL so a category with no correct answers gives NULL instead of a division error; start here and change one thing at a time.

**Expected result.** 13 rows. columns (category, agent_goals, single_call_epsg, agent_epsg, agent_over_single): extraction, 21, 307, 10090, 32.82 | creative_writing, 36, 1823, 32128, 17.63 | summarization, 38, 389, 5948, 15.27 | plus 10 more, last: research, 12, NULL, 5459, NULL.
