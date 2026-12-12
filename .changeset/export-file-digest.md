---
"@ziffr/web": minor
---

A Workspace Export now carries a check number in its first line, and an import refuses a file that was damaged or cut off after it was written. The check number does not prove who wrote the file or that nobody edited it. The file is still not encrypted. The file is deleted when the download ends or is cut off; if the server stops in the middle, at its next start. A Workspace has one export at a time and a server makes at most six; another is asked to try again in a few minutes. A download nobody reads for two minutes is cut off.
