---
"@ziffr/web": patch
---

The app no longer runs out of memory and restarts on a small server when several pages are opened at once. Self-hosters: if you limit the app's container to about 640 MiB, also set `NODE_OPTIONS=--max-old-space-size=448` for it.
