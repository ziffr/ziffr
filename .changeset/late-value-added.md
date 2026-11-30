---
"@ziffr/web": patch
---

Accepting a late value for a locked period now adds it to the total on a Metric that adds up all values, instead of replacing the total with it. On a Metric that keeps all values it is kept beside the others, and the Metric Owner reads what accepting will do before choosing.
