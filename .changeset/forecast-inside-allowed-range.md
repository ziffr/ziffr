---
"@ziffr/web": minor
---

A forecast now stays inside a Metric's allowed range: the expected value and the range it is likely between are cut at the lowest and highest allowed, and a note says where it was cut ("The range is cut at the highest allowed, 100."). The usual range is worked out from the recorded values inside the allowed range and says how many were left out. Nothing changes for a Metric without an allowed range, and the range cannot be set on screen yet.
