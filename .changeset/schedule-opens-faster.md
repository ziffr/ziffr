---
"@ziffr/web": patch
---

The Schedule page opens faster: what it shows is now read from the database in a few requests instead of one after another. The browser also loads far less code for it, and every page a little less.
