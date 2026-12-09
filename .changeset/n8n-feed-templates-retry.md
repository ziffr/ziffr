---
"@ziffr/web": patch
---

The ready n8n Feed templates now wait and send again when Ziffr is down, being updated or an answer got lost, for up to about 24 hours, always with the same Idempotency-Key so nothing is recorded twice. A refused value or a request Ziffr will never take ends in one node, "Ziffr did not take the values", that fails the run with the reason.
