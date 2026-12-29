---
"@ziffr/web": patch
---

Connect n8n now fills in your n8n's address also on a self-hosted Ziffr without a domain. It tells you where to find the id of a Scheduled Export, and the Kit offer API takes flows as n8n exports them: a step's login reference and web address id are left out instead of refusing the offer.
