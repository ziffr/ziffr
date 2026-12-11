---
"@ziffr/web": minor
---

A Derived Metric can now be counted by a longer period than the Metrics it is calculated from, such as a weekly average of a daily Metric: each Metric is combined into the period by its own Aggregation first, and a period that is not over has no value yet.
