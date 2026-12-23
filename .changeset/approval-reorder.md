---
"@ziffr/web": patch
---

Changing the order of Approvers while an Approval is under way no longer lets a value count with a step missing: it counts only once every named Approver has approved.
