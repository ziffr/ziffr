---
"@ziffr/web": minor
---

A Workspace now has an allowance on stored values (Raw Records), 100,000 by default, as a safeguard against a Feed that sends far too many. When it is reached the next value is refused with the code `raw_allowance` (HTTP 409), the Owners are told once, and nothing is deleted or changed; raising the allowance lets values through again.
