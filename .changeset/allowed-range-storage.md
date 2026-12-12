---
"@ziffr/web": minor
---

Developers: a Metric can now store an allowed range, the lowest and the highest value it can hold. Only its owner sets it, a derived metric has none, and a target outside the range is refused. Nothing checks recorded values against it yet.
