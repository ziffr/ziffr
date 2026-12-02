---
"@ziffr/web": patch
---

Self-hosters: the two mail tests on the Installation Settings page now share one limit of three a minute for each Installation Admin. The mailbox poller deletes a handled reply only with the UID EXPUNGE command; on a mailbox server without UIDPLUS it marks the reply deleted and leaves it, so it can no longer remove other messages marked deleted by someone else.
