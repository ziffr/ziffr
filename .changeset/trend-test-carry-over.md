---
"@ziffr/core": patch
---

Two Metrics that follow their own past (each month close to the one before) are no longer taken for "both rising or falling" so easily. That made a real shared driver in such Metrics harder to find in the lagged comparison: now it is found as often as before, and unrelated Metrics that only rise together are still rarely called related.
