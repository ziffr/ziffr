---
"@ziffr/web": minor
---

Self-hosters: the job `POST /api/jobs/exports` now also pushes Scheduled Export files to S3-compatible storage (AWS, Cloudflare R2, MinIO) or an SFTP server, tries again after an outage and emails the Owners if it gives up. An SFTP server's host key is confirmed once and then pinned. The screen to enter the destination follows.
