---
"@ziffr/web": patch
---

Self-hosters: a reply that comes in through the mailbox is now taken at once only when the mail server's name was confirmed on the Installation settings page (or `ZIFFR_MAILBOX_AUTHSERV_ID` is set in the server's environment); the name of the forwarding provider (`ZIFFR_INBOUND_AUTHSERV_ID`) no longer counts for the mailbox, because nothing shows the mailbox's server writes its headers under it. Until a name is confirmed, each mailbox reply waits for the person to confirm it with the emailed link.
