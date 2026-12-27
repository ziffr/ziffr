---
"@ziffr/web": patch
---

Developers: `npx @ziffr/mcp` and the packages `@ziffr/sdk`, `@ziffr/feed-kit`, `@ziffr/feed-sql` and `@ziffr/feed-github` load in Node again. In versions 0.41.0 to 0.46.0 they stopped at start with `ERR_MODULE_NOT_FOUND`.
