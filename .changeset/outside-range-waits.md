---
"@ziffr/core": patch
---

A value outside a Metric's allowed range now waits for approval, with no Workflow needed. It is left out of every number until the Metric Owner (or a Workspace Owner who sees the Metric) approves or rejects it. An approved value counts and carries a note, "approved outside the allowed range (1 to 5) by Anna, 12 Dec", that goes away when the range is widened. The range is still switched off for people, so nothing changes until it is turned on.
