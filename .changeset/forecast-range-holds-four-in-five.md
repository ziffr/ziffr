---
"@ziffr/web": patch
---

A forecast's "likely between" range now holds about 4 times in 5, as it says. It was about 9 in 10 on trends with noise or heavy tails and only about 7 in 10 on random-walk and carry-over series; it is now read from how far the Method's own forecasts missed in the past. On 400 made-up series per kind, 24 to 60 values, 1 to 6 periods ahead, it holds 76 to 93 times in 100 (before: 55 to 98). A series too short to count enough misses keeps the earlier range.
