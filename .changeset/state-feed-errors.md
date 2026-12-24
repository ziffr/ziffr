---
"@ziffr/web": patch
---

Feeds that update as state: a call with more than 500 values now works, up to 20,000, instead of failing with an internal error. A changed set for a Metric whose value may not be replaced is now refused with a plain reason and what to change.
