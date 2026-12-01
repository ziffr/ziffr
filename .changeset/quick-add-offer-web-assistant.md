---
"@ziffr/web": minor
---

Quick add: the Send a value page and your own assistant now offer to create a new Metric that only you see when a value fits none of yours. It is made only after your yes, and only if you may create Metrics.

Developers: `POST /api/v1/metric-matches` may answer an unmatched set of words with `offer`, for a key that may also create Metrics (`metrics:write`).
