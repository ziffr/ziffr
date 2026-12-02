---
"@ziffr/web": patch
---

Developers: the docs site counts page views with our own Plausible, without cookies, when the build sets `DOCS_PLAUSIBLE_SRC`; builds without it count nothing.
