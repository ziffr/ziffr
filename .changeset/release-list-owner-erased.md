---
"@ziffr/web": patch
---

When the Owner of a Release List deletes their account, the list and its Releases now stay. The list is marked as ended: it publishes and tells nobody more, people who were given its numbers can still read them and see "This list has ended", and another Owner of the Workspace can still withdraw a Release. Before, the list and its Releases were deleted with the Owner.
