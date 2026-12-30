# Fetch a Scheduled Export with n8n

Here you can have the files of a [Scheduled Export](../guides/scheduled-exports.md) arrive in your own n8n as soon as they are ready. Use it when you load your numbers into a database or another tool and do not want to download them by hand.

The workflow [`exports-from-ziffr.json`](exports-from-ziffr.json) waits for the message that a run is ready, fetches its files with an Access Key, checks each one against its SHA-256 and hands them to your own step. It has not been tried against a real account: run it once and look at what arrives.

## Set up the workflow

You must be an Owner or Admin in Ziffr. Your n8n needs an `https` address that Ziffr can reach, and a self-hosted one needs `NODE_FUNCTION_ALLOW_BUILTIN=crypto`.

1. In Ziffr, make the export under **Connections → Going out → Scheduled Exports** (for example "Warehouse", CSV, every day at 06:00), if you have none. An export offers only Metrics that every Member sees: first open each Metric, press **Share** and, under **Share with a Group**, give **Everyone in the workspace** a role. Open the export: its id is under **Fetching with a program**.
2. In **Your settings → Access Keys**, create a key: tick **Fetch a Scheduled Export**, pick the export under **Which Scheduled Export**, set **Until** and press **Create key**. It can fetch this export and nothing else.
3. In n8n, import the file. Add a **Header Auth** credential to **List runs** and **Fetch file**: name `Authorization`, value `Bearer`, a space and the key. n8n does not let you publish without it.
4. In **Ziffr event** replace the path with a long random text, turn the workflow on (**Publish**, or **Activate**) and copy its production URL.
5. In Ziffr, open **Connections → Going out → Webhooks**. Add a Webhook with that address, untick **A task or question is given** and **A task is done or closed** (both are ticked already), and tick **An export is ready** and **An export failed**. Press **Add Webhook**, copy the **Webhook secret** (shown once) and press **I have copied it**.
6. Back on the export, choose this Webhook under **Webhook** and press **Save**.
7. In n8n, fill in the **Settings** node: your Ziffr address, the Webhook secret and the export's id (on the export's page, under **Fetching with a program**). With the bundled n8n of a self-hosted Ziffr, "your Ziffr address" is not the one in your browser: without a domain it is `https://ziffr.internal:8443` (with a domain, your domain, plus the port if it is not 443). Publish the workflow again if your n8n asks for it.
8. Put your own steps after **Your step: load the files** and, to hear of a failed run, after **Your step: a run failed**. Publish again.

A key fetches at most 2 files at once, so **Fetch file** comes with **Batching** set to one file every 500 milliseconds. Keep it. If you imported the file earlier, add it under **Options → Add option → Batching**: **Items per Batch** `1`, **Batch Interval** `500`.

A Workspace holds at most 5 Webhooks, unless whoever runs your Ziffr changed that. This export takes one, and each [task template](README.md) takes another: see [Webhooks](../guides/webhooks.md#limits).

To try it, press **Run now** on the export. The run can take up to five minutes to reach n8n. The files arrive as `run-1-values.csv`, `run-1-metrics.csv` and `run-1-manifest.json` (CSV format).

## What it does

- Refuses a message whose signature does not match or that is older than five minutes.
- Takes only messages of the export named in Settings. It builds the addresses it calls from Settings, never from the message.
- Remembers the newest run it fetched. A message that never arrived is caught up with the next one, and a repeated message fetches nothing. This memory lasts while the workflow is on.
- A file that does not match its checksum stops the execution.

Ziffr keeps a run's files for 48 hours, unless your Installation says otherwise. A run counts as fetched once every file of it has been. A run not fetched by then is gone, and the export's page warns you.

## Related

- [Scheduled Exports](../guides/scheduled-exports.md)
- [Webhooks](../guides/webhooks.md)
