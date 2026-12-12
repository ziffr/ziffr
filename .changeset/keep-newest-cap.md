---
"@ziffr/web": patch
---

Self-hosters: the number of newest values a Metric keeps unfolded can be at most 5000 (was 100000), so a busy Feed's period always fits in one read; larger settings are lowered to 5000.
