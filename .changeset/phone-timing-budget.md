---
"@ziffr/web": patch
---

Developers: `scripts/phone-timing.mjs` times the five phone jobs on a production build (390x844, 4x CPU, Fast 4G) and fails over 100 ms to first paint or 1 s to a finished page; the release checklist runs it.
