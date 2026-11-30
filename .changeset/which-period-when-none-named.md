---
"@ziffr/web": patch
---

An assistant no longer picks the period for you while two are possible. When you give a value without saying when it is for, and the period that ended last still has no value although it is asked for, nothing is recorded and the assistant asks which one you mean. Programs that call the API keep the current period, and their answer now names the period still missing (`missing_period`, for keys that may read metrics).
