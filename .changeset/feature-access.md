---
"@ziffr/web": minor
---

Feature Access: a gate for features that are not in every Plan. Ziffr Cloud sets, per Plan and per account, what a feature allows (on or off, or a number) and pushes it to the Installation through `PUT /api/cloud/v1/feature-access`; the new Feature access page of the Installation settings shows each feature and where its value comes from. An Installation without Ziffr Cloud has every feature on. Nothing is gated yet.
