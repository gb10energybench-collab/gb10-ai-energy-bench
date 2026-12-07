# The verification engine

The Verify page re-derives the published numbers and checks the data for internal consistency in the reader's browser. Nothing is sent anywhere.

## Checks

1. **File integrity**: SHA-256 of every data file against `site/data/manifest.json`.
2. **Goals against attempts**: every kept goal equals the sum of its attempts for chip, GPU, DCGM and CPU energy within 0.05%, and for board energy within 0.5%. The goal's board total comes from the store's own integration of the DC_INPUT rail, while attempts use the paper's overlap rule; the two methods differ by a median of 0.07%.
3. **Excluded goals**: listed with their reason; those whose totals do not add up are shown, since faulty rail records are why they are excluded.
4. **Exclusions are consistent**: the goals flagged as faulty in the agreement data are exactly the excluded ones.
5. **Outcome logic**: a goal judged correct must have completed.
6. **CPU split**: CPU_P plus CPU_E counters equal the CPU counter on every kept attempt.
7. **Phases cover the attempt**: agent phase energy adds up to the attempt's chip energy (median 99.8%).
8. **Rail sampling rate**: about ten samples per second on kept attempts; above fifteen would mean duplicated samples.
9. **Stored checks equal recomputed checks**: SOC_PKG versus package and DCGM versus GPU counter, recomputed from the readings.
10. **Agreement data matches the attempts**.
11. **Physics sanity**: board energy is above chip energy; the three rails CPU_GPU, VCORE and PREREG cover SOC_PKG.
12. **Published numbers reproduce**: the FP8 saving, the agent to single call range, the engine comparison with every reading, the agreement by task length, the board fit and the leaderboard task counts, recomputed from the goal data and compared with `site/data/paper_values.json` (the paper's printed values) within their rounding.

A red line is a finding: it says exactly what does not add up. The report can be downloaded as JSON.
