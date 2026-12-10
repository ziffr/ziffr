---
"@ziffr/web": patch
---

A forecast whose range goes below 0 (or above 100 % for a percentage) now says so in a plain line when the Metric has never been there ("The range goes below 0. Profit has never been below 0."). The range itself is shown as worked out and the forecast is never refused for it, because a Metric that has not been negative can become so. A flat count that really doubles (six months of 1, then six of 2) is again said to have changed level, while a straight falling line in whole numbers is not.
