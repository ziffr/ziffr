---
"@ziffr/core": patch
---

Deleting an account together with its Workspaces is safer: a block that lands just before the run now stops it before anyone is signed out, and if a run stops part-way, the mail to the person and to the Workspace's people says what really was deleted.
