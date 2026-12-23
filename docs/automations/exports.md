# Fetch a Scheduled Export with n8n

The workflow [`exports-from-ziffr.json`](exports-from-ziffr.json) waits for the `export.ready` message of a [Scheduled Export](../guides/scheduled-exports.md), fetches the run's files with an Access Key, checks each one against its SHA-256 and hands them to your own step. It has not been tried against a real account: run it once by hand and look at what arrives.

## Set up

1. In Ziffr, under **Settings → Webhooks**, add a Webhook with the events **An export is ready** and **An export failed**. Keep its signing secret.
2. Under **Connections → Going out → Scheduled Exports**, open the export, choose that Webhook and save. The page shows the export's id.
3. Under **Settings → Access Keys**, create a key of the kind **Fetch a Scheduled Export** for this export. It can fetch this export and nothing else.
4. In n8n, import the file. Fill in the **Settings** node (your Ziffr address, the signing secret, the export's id).
5. Add a **Header Auth** credential to **List runs** and **Fetch file**: name `Authorization`, the value is the word `Bearer`, a space and the key.
6. Replace the path of **Ziffr event** with a long random string, activate the workflow and put its production URL into the Webhook.
7. Put your own steps after **Your step: load the files** and, if you want to be told of a failed run, after **Your step: a run failed**.

A self-hosted n8n needs `NODE_FUNCTION_ALLOW_BUILTIN=crypto`.

## What it does

- Refuses a message whose signature does not match or is older than five minutes.
- Takes only messages of the export named in Settings. The addresses it calls are built from Settings, never from the message.
- Remembers the newest run it fetched, so a message that never arrived is caught up with the next one, and a repeated message fetches nothing. The memory lasts while the workflow is active.
- Each file arrives as `run-<number>-<name>`. A file that does not match its checksum stops the execution.

Ziffr keeps a run's files for a limited time (48 hours unless your Installation says otherwise). A run not fetched by then is gone, and Ziffr warns on the export's page.
