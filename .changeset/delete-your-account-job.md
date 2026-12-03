---
"@ziffr/web": minor
---

Deleting your account now happens: on the day it is due, Ziffr signs you out everywhere, removes you from your workspaces, hands your work to the workspace's Owner and erases your details. A person who owns a workspace is never deleted this way; the request ends and nothing is erased. A code can be asked for five times a day. Self-hosters: call `POST /api/jobs/account-deletions` with the job secret every few minutes.
