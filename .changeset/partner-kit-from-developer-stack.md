---
"@ziffr/web": minor
---

Developers: the stack helper can write an exported automation into a Starter Kit's folder without credentials, webhook ids, Settings texts or picked sheets and channels, so it passes the kit check.

A Kit offer now says for each flow where it reads from and where it sends to, and lists what a person should look at before accepting it. `ziffr-pack check-kit` prints the same report. The check also refuses webhook ids and web paths with an id in them.
