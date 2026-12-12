---
"@ziffr/pack": patch
---

The Pack command line (`npx @ziffr/pack check my.pack.json`) no longer crashes on start: one internal import was missing the `.js` ending Node needs.
