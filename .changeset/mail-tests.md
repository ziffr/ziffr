---
"@ziffr/web": minor
---

The mail settings now have two tests side by side: Send a test email, which says in plain words what failed (host not found, nothing at that port, the wrong kind of connection, the login, the sender address, the message not accepted), and the new Receive a test email, which sends a message to the mailbox for replies with a plus address, reads it back and says what failed, including the name of the mail server. Both allow three a minute, and Health shows the last success and last failure of each.
