# GB10Bench measurement protocol (Suite v1.0)

A GB10Bench number is comparable only with results produced under the same suite fingerprint (see `VERSION`).

1. **Workload.** The tasks in `tasks.json`, each in the workflows defined in `harness.json`, on a setup from
   `setups.json`, one request at a time. A goal is one task given to one setup; its energy includes every attempt.
2. **Energy.** Gross energy over each attempt's task window, from the firmware counters (chip package, GPU, CPU), the
   driver's DCGM GPU reading and the ten power rails; board energy from the internal DC input rail.
3. **Units.** EpG: energy per submitted goal. EpCG: per completed goal. EpSG: per successful goal, charging every failed
   attempt and every wrong answer to the correct ones. Each task counts once in a comparison.
4. **Success.** The task's expectation in `tasks.json` and the rules in `rules.json`; where no rule applies, the category
   rubric in `rubrics.json`.
5. **Report.** For each setup and workflow: submitted, completed, judged and correct goals beside EpG, EpCG and EpSG for
   the chosen reading, and the machine's description.
