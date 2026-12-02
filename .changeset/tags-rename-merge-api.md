---
"@ziffr/web": minor
---

Programs can now rename a Tag and merge two Tags through the API, the SDK and the MCP Server (`rename_tag`, `merge_tags`), with a new key scope "Rename and merge Tags". Only a program's own Access Key of an Owner or Admin can hold it, an assistant's connection never does, and deleting a Tag stays on the Tags page.
