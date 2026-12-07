# How to read GB10Bench

## 1. The goal is the unit

A goal is one task given to one configuration. A goal can take several attempts: in the timeout experiment, the first one, two or three attempts were stopped on purpose. The energy of a goal is the energy of all its attempts, so failures are never free. Goal 1645 is the worked example: two timeouts, then a correct answer.

## 2. Three measures

1. EpG, energy per submitted goal: what a configuration spends, on average, when you give it a task.
2. EpCG, energy per completed goal: what it spends for each goal that finishes, right or wrong.
3. EpSG, energy per successful goal: what it spends for each answer verified as correct, charging every failed attempt and every wrong answer to the correct ones. EpSG uses only goals with a fixed success rule.

These measures come from earlier work on goal level energy accounting (arXiv:2605.22883). Every table shows the four counts beside them: submitted, completed, judged and correct.

## 3. Choosing a reading

1. What the whole chip used: the package counter (the default).
2. What the board drew: DC_INPUT. Never add SYS_TOTAL to it; the two overlap.
3. GPU work, or matching a lab that uses NVIDIA tools: the GPU counter or DCGM, knowing DCGM reads about a fifth lower.
4. A CPU side change: the CPU counters; the CPU_P rail shows it over time.
5. Tasks shorter than a second: report the agreement between readings, not one corrected value.

## 4. Fair comparisons

Two rows are compared only on the tasks both ran, and each task counts once (the mean over its repeated goals), because some configurations ran some tasks several times. Change one thing at a time and read the success rate next to the energy.

## 5. Flags and exclusions

1. Excluded goals are left out of every result and kept in the data with their reason: excess rail samples, a rail gap over 5 s, an unreachable model server, and llama.cpp runs before the fix.
2. CPU drift: the first vLLM Mistral 7B session, whose CPU power rose while the model stayed the same. Kept and flagged.
3. Tool fault: seven tasks whose agents ran without the tools they need. Kept, flagged and counted as attempted.

## 6. Limits

1. One machine (one Acer Veriton GN100). Other GB10 owners can repeat the checks.
2. No external meter: readings are checked against one another.
3. The rail locations are not publicly documented.
4. One request at a time: batching, concurrent requests and training may split energy differently.
5. Engine comparisons depend on the session; the later rerun had too few judged shared tasks to settle a saving.

## 7. Glossary

1. Counter: a running energy total kept by the chip firmware, read at the start and end of the task.
2. Rail: the power of one supply line, sampled about ten times a second.
3. DCGM: NVIDIA's data center GPU manager; its energy field is what many tools report.
4. Task window: the time from the start to the end of one attempt's work.
5. Rest of chip: package minus GPU minus both CPU counters.
6. Single call: one model request answers the task. Agent: the model plans, uses tools and writes a final answer over several calls.
