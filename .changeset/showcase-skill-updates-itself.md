---
"@ziffr/showcase": minor
"@ziffr/web": patch
---

The Showcase skill now updates itself. `showcase skill install` writes a tiny stub once; the stub runs `showcase skill print`, which shows the current text from the Showcase server (or the copy packaged with the command, with a note, when the server cannot be asked). `showcase skill version` says which one is in use. A Claude Code plugin folder with the same stub is included for a marketplace to host.
