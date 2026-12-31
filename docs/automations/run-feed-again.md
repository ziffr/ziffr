# Run a Feed's workflow again when a number is missing (Automation Template)

A [Feed](../guides/feeds.md) sends numbers on its own schedule. When one has not arrived by its Due Date, Ziffr sends `value.missing`, naming the Feed. This n8n workflow receives it and starts the Feed's workflow once more. Not yet tried against a real account.

## Set up

1. In the n8n workflow that sends the Feed, switch on **Something changed** and leave the schedule on. Its note **How it updates** says how to make the credential **Ziffr change call** and the path. Copy the Production URL.
2. Download the file: in Ziffr open **Connections → Going out → Webhooks**, **Ready-made workflows for your n8n**, **Run the Feed's workflow again** (or take [run-feed-again-from-ziffr.json](run-feed-again-from-ziffr.json)). Import it.
3. Add a Webhook in Ziffr with the event **A number is missing after its Due Date** and copy its secret.
4. In **Settings** enter the Feed's name as it is in Ziffr, the secret, a long random `startKey` of your own (a download from Ziffr already holds one) and the Production URL from step 1. Give **Call the Feed's workflow** the credential **Ziffr change call**.
5. Replace the Webhook node's path with a long random string, activate, and put the production URL into the Webhook in Ziffr.

A Feed workflow without **Something changed** needs a webhook trigger of its own with that credential.

Another system can start it too, with the header `Authorization: Bearer <startKey>`.

It starts the workflow at most once an hour, so several Metrics missing together give one run. `value.missing` is sent once for each Metric and period: a run that still brings nothing is not repeated.

## Make and Zapier

The same works without n8n: a Make **Custom webhook** or a Zapier **Catch Raw Hook** receives the message. In Ziffr, tick **A number is missing after its Due Date** on that Webhook (other events only if you want them too). Check the [signature](../guides/webhooks.md#verifying-a-message), filter on `type` = `value.missing` and `data.feed.name`, then run the scenario or Zap that sends the Feed.
