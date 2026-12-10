---
"@ziffr/web": patch
---

A forecast no longer shows a value the Metric cannot take: the range of a count or an amount that has never been negative stops at 0, a percentage stays within 0 to 100 %, and a line says "cannot go below 0, so the range stops there". Where the expected value itself would be impossible, Ziffr says there is no forecast for that date. The chart draws the same cut range. A straight falling line written in whole numbers is also no longer said to have "changed level" because of rounding.
