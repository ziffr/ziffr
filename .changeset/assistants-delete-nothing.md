---
"@ziffr/web": minor
---

An AI assistant can no longer delete a Metric: asked to, it says what deleting would do or what stands in the way and gives you the link to delete it yourself in Ziffr, and Ziffr refuses a deletion made with an assistant's sign-in. After creating a Metric it also says what happened about each first message. Developers: your own Access Key still deletes through the API, `GET /api/v1/metrics/{slug}/deletion` previews it, creating a Metric answers `first_messages`, and the MCP tool `delete_metric` now takes only `slug`.
