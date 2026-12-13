---
"@ziffr/web": minor
"@ziffr/mcp": minor
"@ziffr/sdk": minor
---

Ziffr can now mail a deck for you. An assistant or program with the new permission "Send decks" (off unless you tick it) prepares the mail; it goes when you press Send in Ziffr, or on your spoken yes to an address you approved there yourself. The file is PowerPoint or PDF, the words are fixed, replies go to you, and Ziffr tells you what went to whom. Also: the daily limit on deck files now holds when many requests come at once.

For operators: mailed decks can have a sender of their own (`ZIFFR_DECK_MAIL_FROM`, and with Amazon SES `ZIFFR_DECK_MAIL_SES_CONFIGURATION_SET`), best on a subdomain. A hosted Installation mails no deck until the sender is set; a self-hosted one uses its usual sender.
