---
"@ziffr/web": patch
---

Self-hosters: deleting a Metric or a value is much faster on large installations (a test with 1,000 values went from 1.9 seconds to under 0.1 second), because the database now has the indexes it was missing. Applying the update briefly locks writes while they are built.
