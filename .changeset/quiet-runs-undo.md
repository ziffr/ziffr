---
"@ziffr/web": patch
---

Pressing Undo while a Workflow is still working no longer asks for Approval again on the restored value, nor publishes or locks what was taken back. Two Workflow runs at the same moment no longer finish a running total twice and send its messages twice.
