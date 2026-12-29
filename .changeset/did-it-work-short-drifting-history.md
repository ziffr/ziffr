---
"@ziffr/web": patch
---

"Did it work?" now claims no change where a short history cannot rule out that a Metric's ups and downs carry over from one period to the next. Before, a Metric with no change that drifts (carry-over, or a random walk) could be told it changed in up to 1 case in 4 or worse; it is now at most about 1 in 14 in our simulations. The price is that a real change on a short history is found less often.
