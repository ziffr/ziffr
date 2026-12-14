---
"@ziffr/web": minor
---

Developers: the `@ziffr/showcase` command can now work against a Showcase service with a Showcase Key: `status`, `list`, `push`, `apply`, `verify`, `reset`, `teardown`, `extend` and `link`, with a progress line while a build runs. The key is read from a file only you can read, from `ZIFFR_SHOWCASE_KEY` or from a prompt, and is never printed. Building on this machine stays available with `--local`.
