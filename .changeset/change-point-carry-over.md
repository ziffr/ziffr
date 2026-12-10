---
"@ziffr/web": patch
---

The change point no longer finds a change in numbers that only drift or follow their own past, such as a random walk, a slow wave or a Metric with a yearly season. It now looks for a change in 2 % to 4 % of such series instead of 20 % to 95 %, and a small step in a short series is found less often.
