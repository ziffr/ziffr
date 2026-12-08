---
"@ziffr/web": patch
---

A Stand-in for an Approver now has to see the Metric: only people who see every Metric on the Workflow can be chosen, and naming one no longer shows them a number. A saved Stand-in who does not see one of them stays saved, is passed over for that Metric, and the Workflow's owner is told in the editor. Someone an Approval was moved to can no longer hand it on (the Workflow's owner, Owners and Admins still can), and it never passes to a Stand-in of theirs.
