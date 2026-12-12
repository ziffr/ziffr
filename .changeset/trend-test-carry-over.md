---
"@ziffr/core": patch
---

Ziffr now allows for Metrics that strongly follow their own past when it tests whether two Metrics share a trend. Such Metrics are compared on their values more often, so a real shared driver is found again (in about 87 of 100 lagged comparisons). In exchange, Ziffr is a little more willing to say something about unrelated Metrics that share a gentle trend with month-to-month carry-over: at 36 and 60 months a strength word is given in up to 7.5 of 100 such cases, up from about 5. At 12 and 24 months it stays near 5 of 100 (4.8 and 4.0). On short series the carry-over is estimated too low, so this rarely applies there.
