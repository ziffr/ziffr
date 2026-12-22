---
"@ziffr/web": minor
---

Self-hosters: the job `POST /api/jobs/exports` now also pushes Scheduled Export files to S3-compatible storage (AWS, Cloudflare R2, MinIO), tries again after an outage and emails the Owners if it gives up. The screen to enter the storage follows.
