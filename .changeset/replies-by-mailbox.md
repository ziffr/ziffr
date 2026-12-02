---
"@ziffr/web": minor
---

Self-hosters: Ziffr now reads the mailbox for replies saved under Installation settings. Every minute it takes at most 50 replies, saves them like forwarded ones and deletes each from the mailbox once it is saved; mail without a Ziffr code is left alone, a reply held for confirmation stays for up to 14 days, and Health shows when the last check worked or why it did not. The job `POST /api/jobs/replies` is called by the Docker clock; with another scheduler, add it every minute (see the jobs guide).
