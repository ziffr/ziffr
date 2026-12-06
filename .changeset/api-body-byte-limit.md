---
"@ziffr/web": patch
---

The API now stops reading a request body as soon as it is larger than the limit, and counts bytes rather than characters.
