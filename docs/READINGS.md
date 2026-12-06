# The 15 energy readings of the GB10

What each reading is called, what this campaign showed about it, and what to use it for.
"Showed" means measured agreement on about 1,500 AI goals longer than 4 s. It describes how the readings behave, not how the board is wired.

| Reading | Kind | Idle | During AI goals | What the campaign showed | Use it for |
|---|---|---|---|---|---|
| package | counter | 40 W | 72 to 99 W | matches the soc_pkg rail within 0.1 % on long goals | energy of the whole chip: the headline number |
| GPU | counter | 25 W | 39 to 62 W | changes most between models and engines; gpu rail matches it | GPU side comparisons; tuning work that stays on the GPU |
| CPU performance cores | counter | 1.7 W | 7 to 13 W | rises with engine CPU work and with harness problems | CPU cost; spotting a session that drifts |
| CPU efficiency cores | counter | about 0 W | about 0.03 W | almost never used by these workloads | little |
| DCGM GPU energy | driver | 21 W | 30 to 53 W | 78 to 80 % of the firmware GPU counter; scattered below 1 s | comparing with labs that use standard NVIDIA tools |
| dc_input | rail | 59 W | 94 to 140 W | about 124 W on average during AI work, against 87 W for the package | what the board draws (internal DC, after the adapter) |
| sys_total | rail | 60 W | like dc_input | 0.5 W above dc_input on every goal | a second board reading; never add the two |
| soc_pkg | rail | 40 W | like package | the sampled twin of the package counter | checking the package; finding bad records |
| cpu_gpu | rail | 27 W | 45 to 75 W | equals CPU + GPU counters within 0.3 % | checking the CPU and GPU split |
| cpu_p, cpu_e | rails | | | sampled twins of the CPU counters, about 1 W lower | CPU timelines within a goal |
| gpu | rail | 25 W | like GPU counter | equals the GPU counter within 0.5 % | GPU timeline within a goal |
| vcore | rail | 4.7 W | 10 to 16 W | follows the rest of the chip, not the CPU cores, despite its name | with prereg: a measured view of the rest of the chip |
| prereg | rail | 8.6 W | 11 to 14 W | follows the rest of the chip | as above |
| dla | rail | 0.13 W | 0.13 W | never rises: the accelerator is not used by these workloads | confirming it is unused |
| rest of chip | derived | 12.5 W | 24 to 27 W | package minus GPU minus CPU; nearly constant across models; vcore + prereg track it | the cost of running the chip beyond its cores |

**Never add overlapping readings:** package and soc_pkg; dc_input and sys_total; GPU counter, gpu rail and DCGM; cpu_gpu and the CPU and GPU counters.

**Short goals:** sampled readings (rails, DCGM) carry edge error for windows of a few seconds or less. The counters are read at the window boundaries; their own refresh timing still limits very short windows. See query 2 in [QUERIES.md](QUERIES.md).
