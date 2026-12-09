---
"@ziffr/web": minor
---

An API batch that stops half way, because the sending program or Ziffr died, can now be sent again with the same Idempotency-Key. Ziffr keeps each item's result as it goes; after 60 seconds without progress the retry carries on after the last item taken, without recording those again (so an "add up" Metric does not count them twice; at most the one value in hand when the call died can be taken twice), and answers with all items in order. This holds for up to 50 values, a table of values and a Feed batch, and the dead Feed batch no longer blocks the Feed for 10 minutes.
