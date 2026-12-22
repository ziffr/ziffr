---
"@ziffr/web": minor
---

Self-hosters: a new job, `POST /api/jobs/exports`, writes the files of Scheduled Exports when they are due and deletes them after their time. Docker Compose calls it by itself; with your own scheduler, call it every five minutes. The screens to set exports up and fetch the files follow.
