---
"@ziffr/web": minor
---

Every n8n flow you download from Ziffr can now be started by calling its webhook, from Ziffr or any other system. The file comes with its own address and keys, shown in its Start here note, and refuses every other call. The task, export and Feed flows no longer need NODE_FUNCTION_ALLOW_BUILTIN for Ziffr's signature.
