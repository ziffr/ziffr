---
"@ziffr/core": patch
---

Ziffr is being careful about trends: a Metric that strongly follows its own past (each month very close to the one before) is no longer called "rising" or "falling" just because it drifted that way, so there are fewer false "found something" answers. A real shared driver in such Metrics is still found in 87 of 100 lagged comparisons (36 months, driver carrying over 0.8), and unrelated Metrics that share a gentle trend are given a strength word in 7 to 8 of 100 cases at most.
