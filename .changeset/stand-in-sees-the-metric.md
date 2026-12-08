---
"@ziffr/web": patch
---

A Stand-in for an Approver now has to see the Metric: only people who see every Metric on the Workflow can be chosen, and naming one no longer shows them a number. Someone an Approval was moved to can no longer hand it on (the Workflow's owner, Owners and Admins still can), and it never passes to a Stand-in of theirs. Adding a Metric to a Workflow removes the Stand-ins who do not see it.
