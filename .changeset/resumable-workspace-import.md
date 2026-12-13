---
"@ziffr/web": minor
---

A long Workspace import that stops (the server was restarted) now keeps what it wrote up to its last saved batch for six hours, so the same file can continue from there instead of starting again. A different file is refused, and nothing is sent.
