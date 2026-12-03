---
"@ziffr/web": patch
---

Links to answer or approve from a message are safer: the link's code now sits after a `#`, so it appears in no server log. If a link was used and it was not you, open the Action in Ziffr and press "This wasn't me": your links end, the Owners are told, and an Owner can reopen a Question that was answered that way. A Stand-in taking over or going Away ends your links, and a send-back comment over 1,000 characters is refused instead of cut.
