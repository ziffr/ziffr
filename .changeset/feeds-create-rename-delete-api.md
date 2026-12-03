---
"@ziffr/web": minor
---

Programs can now create, rename and delete a Feed through the API, the SDK and the MCP Server (`create_feed`, `rename_feed`, `delete_feed`), with a new key scope "Create, rename and delete Feeds". Only a program's own Access Key of an Owner or Admin can hold it, an assistant's connection never. A Feed made this way has no Feed Key: a person makes it in Ziffr, on the Team page. Deleting a Feed stops its keys and keeps the values it sent.
