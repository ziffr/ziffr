---
"@ziffr/showcase": patch
---

The Showcase File check now refuses a Metric whose own stated values (`values`, a point, `level`, `from`, `to`) lie outside its allowed range, naming the Metric and the value. Verify no longer reports a false difference for a Target Range outside the allowed range.
