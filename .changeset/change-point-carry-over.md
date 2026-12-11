---
"@ziffr/web": patch
---

The change point no longer finds a change in numbers that only drift or follow their own past, such as a random walk, a slow wave or a Metric with a yearly season. In series with no change it now finds one in up to 4 % of series of 24 periods (before: 3 % to 94 %) and up to 7 % of 12 (a random walk is the highest; the upper end of each measured range, rounded up). The price: small steps and, above all, a real turn in trend are found less often in short series. A step of 5 typical misses is found in about 60 of 100 series of 24 periods (98 before), and a turn in trend of 0.8 typical misses a period in about 43 of 100 (every one before); at 36 periods, 86 and 92 of 100, at 60 about all. A "nothing stands out" for a short series therefore means "not shown", and the Heads-up for a change of direction speaks up less often there. A better way to read the carry-over is a follow-up (a separate issue).
