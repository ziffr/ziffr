---
"@ziffr/showcase": minor
"@ziffr/core": minor
---

A Showcase File can now hold a Metric calculated from numbers another Workspace offers. An Offer takes `allowCalculations: true`, and a formula names an offered number as `{workspace/metric}`, as in "ARR per head" in the Fund example. The file check refuses an Offer without the switch, a calculated Metric that is offered on, and an Alert on one, each with its path and a plain sentence. The Runner builds these Metrics after the Offers and works out their values, and the handover describes them in plain words.
