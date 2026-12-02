---
"@ziffr/web": patch
---

Developers: the fresh-install test now runs against a real IMAP server (GreenMail) and checks replies by email through the mailbox: a reply to a Prompt is recorded and the mailbox is empty afterwards, an unconfirmed reply stays flagged, a message without a token is left alone, a wrong password is named in plain words, and Receive a test email deletes its own message.
