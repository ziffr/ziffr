---
"@ziffr/web": patch
---

"Did it work?" is now careful with short histories: where Ziffr cannot rule out that a Metric just drifts (a good month tends to follow a good month), it claims no change. We would rather say nothing than call a drift a change. Before, such a Metric could be told it changed in 1 case in 4 or worse, now in at most about 1 in 14 in our simulations; the price is that a real change on a short history is found less often.
