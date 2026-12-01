---
"@ziffr/web": patch
---

Developers: the Help panel's search index is no longer kept in Git, so user guide changes stop conflicting over it. `pnpm install` and the web scripts build it; if merging `main` into an older branch reports it as deleted on one side, delete it.
