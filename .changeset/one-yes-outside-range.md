---
"@ziffr/web": patch
---

A value outside the allowed range when the Workflow approves every value is decided once if the same person may do both: their yes counts for the range and for the Workflow step. A value the Workflow also holds for Unusual-Value reasons is still asked of the Approvers. The Audit Log no longer shows the allowed range of an approval to someone who cannot see that Metric.
