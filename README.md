<p align="center">
  <img src="site/assets/logo.svg" width="150" alt="GB10Bench logo">
</p>
<p align="center"><b>What does a correct AI answer cost in energy?</b><br>
Fifteen readings per attempt · energy per submitted, completed and successful goal · one NVIDIA GB10</p>
<p align="center">
  <a href="https://gb10energybench-collab.github.io/gb10-ai-energy-bench/"><img alt="Leaderboard" src="https://img.shields.io/badge/leaderboard-live-7cf3ff"></a>
  <a href="https://gb10energybench-collab.github.io/gb10-ai-energy-bench/#verify"><img alt="Verify" src="https://img.shields.io/badge/verify-in%20your%20browser-5ee6a8"></a>
  <a href="TUTORIAL.md"><img alt="SQL lessons" src="https://img.shields.io/badge/SQL%20lessons-50-b48cff"></a>
  <a href="LICENSE"><img alt="Code: MIT" src="https://img.shields.io/badge/code-MIT-blue"></a>
  <a href="LICENSE-DATA"><img alt="Data: CC BY 4.0" src="https://img.shields.io/badge/data-CC%20BY%204.0-orange"></a>
</p>

# GB10Bench: the energy of AI goals on NVIDIA GB10

**Leaderboard:** https://gb10energybench-collab.github.io/gb10-ai-energy-bench/

GB10Bench is an open benchmark of what a correct AI answer costs in energy on one NVIDIA GB10 machine (Acer Veriton GN100). Every goal an AI system was given is measured with fifteen energy readings per attempt, and the energy of failed attempts and wrong answers is charged to the goals that succeeded.

## What you can do here

1. **Compare configurations.** The leaderboard has one row per model, precision, serving engine and workflow, with the four goal counts (submitted, completed, judged, correct) beside energy per submitted, completed and successful goal (EpG, EpCG, EpSG), for any of five readings.
2. **Change one thing at a time.** The Compare page measures a single lever (precision, workflow, engine or model) on the tasks both sides ran, with every reading side by side.
3. **See inside a goal.** Every goal opens to its attempts, the ten rails, the checks between readings and, for agents, the planning, execution and synthesis phases.
4. **Check every number.** The Verify page recomputes the published results in your browser and checks every goal, attempt and reading for consistency.
5. **Reproduce the analysis with SQL.** Fifty tested lessons run in the browser on the same tables as the paper ([TUTORIAL.md](TUTORIAL.md)).

## Three findings

1. An agent used 3.6 to 5.1 times as much chip energy per successful goal as a single call on the same tasks, while energy per output token stayed nearly the same.
2. FP8 instead of bf16 cut chip energy per successful goal by 46% for Qwen3 4B agents without losing accuracy.
3. When the CPU side changes, a GPU only measurement can pick the opposite engine from the chip and board readings.

All three are computed live on the site from the released data.

## Repository

```
site/                    the leaderboard website (static, served by GitHub Pages)
  index.html             single page application
  assets/                style, logo, JavaScript (no build step)
  data/                  goals, attempt details, agreement data, SQL tables, lessons
  TUTORIAL.md            the 50 SQL lessons
scripts/
  build_site_data.py     adds paper values, sample traces and the manifest from the release inputs
  check_anonymity.sh     run before every push
docs/
  GUIDE.md               how to read the benchmark
  VERIFY.md              what the verification engine checks
  SITE_DATA.md           the data files and tables the site uses
.github/workflows/pages.yml   publishes site/ on every push to main
```

## Run it locally

```
cd site
python -m http.server 8000
```

Then open http://localhost:8000. The SQL playground and the space background load DuckDB and three.js from cdn.jsdelivr.net on first use.

## Data

The site's data covers 1,689 goals and 1,752 attempts: the eight campaign configurations (seven on vLLM, one on SGLang), the timeout experiment, the pilot and a later rerun. Excluded goals stay in the data with their reason. Prompts, model answers, paths and host names are not included. The full database (SQLite and Parquet, with raw samples) is published as a versioned dataset. The dataset holds 21,616,099 raw samples (1,790,647 energy, 17,949,970 rail and 1,875,482 GPU samples).

## Licences

Code: MIT ([LICENSE](LICENSE)). Data: CC BY 4.0 ([LICENSE-DATA](LICENSE-DATA)). Model names and benchmark task identifiers belong to their owners.

## Citation

The paper describing GB10Bench is under double blind review. A full citation will be added after the review.
