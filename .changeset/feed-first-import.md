---
"@ziffr/web": patch
"@ziffr/core": patch
"@ziffr/sdk": patch
"@ziffr/feed-kit": patch
---

**A first import of past values no longer times out.** Ziffr records a batch from a Feed several times faster. The SDK waits for a batch that is still running instead of failing, and the Feed runner sends past values 100 at a time and names the numbers you did not choose in one line.
