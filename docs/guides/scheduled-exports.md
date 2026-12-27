# Scheduled Exports

A Scheduled Export writes chosen Metrics and their values to files on a schedule, for a BI tool or a warehouse to load. An Owner or Admin sets it up under **Connections → Going out → [Scheduled Exports](https://app.ziffr.net/connectors/going-out/exports)**.

## Set up an export

Example: Northwind loads Revenue into its warehouse every night.

1. Share Revenue with **Everyone** (the **Share** button on the Metric). An export holds only what every Member sees, so other Metrics are not offered.
2. Open **[Scheduled Exports](https://app.ziffr.net/connectors/going-out/exports)** and press **New Scheduled Export**.
3. Fill in **Name**, such as "Warehouse file", and tick the Metrics.
4. Choose **Format** (**CSV** or **JSON**), when it **Runs**, **At** and the **Time zone**.
5. To be told when a run is ready or fails, choose a **Webhook**.
6. Press **Create Scheduled Export**.

The export has a page of its own with its runs, **Run now**, the storage settings, and **Delete Scheduled Export**.

## Fetch the files with a program

1. Open the export and note its id under **Fetching with a program**.
2. Make an [Access Key](access-keys.md), choose **Fetch a Scheduled Export** and pick this export.
3. Ask for the newest run:

```sh skip="needs the id of your own Scheduled Export"
curl -H "Authorization: Bearer $ZIFFR_ACCESS_KEY" https://app.ziffr.net/api/v1/exports/EXPORT_ID/runs/latest
```

The answer describes the run and its files. The other calls are in [Scheduled Exports in the API](api.md#scheduled-exports). With n8n, [this workflow](../automations/exports.md) fetches a run as soon as it is ready and checks every file.

## Have Ziffr send the files

On the export's page, under **Send to your storage**, choose S3-compatible storage or an SFTP server and enter its details. For SFTP, Ziffr shows the server's fingerprint: compare it with the one from your administrator and press **It matches: confirm**. Files go only to a confirmed server.

Each run gets a folder of its own. When `manifest.json` is there, the run is complete. A failed upload is tried again until the files expire. Whoever runs this Ziffr can switch sending off.

## What a run holds

Each run is numbered and is a full copy of the recorded values, so corrections and deletions come through.

| File | Holds |
| --- | --- |
| `values.csv` or `values.json` | One line per value |
| `metrics.csv` or `metrics.json` | One line per Metric in the run |
| `manifest.json` | Format version, export id, run number and time, row counts, size and SHA-256 of each file, the Metrics left out. Written last. |

## Limits

- A Metric that Members may no longer see, or an archived one, is left out and counted in the manifest.
- A run is at most 50 MB and its files are kept 48 hours, unless whoever runs this Ziffr set other limits. A run that is too large fails; nothing is cut short.
- A Workspace has at most 10 Scheduled Exports.
- A [Workspace Export](../user-guide/25-workspace-settings.md#workspace-export) does not carry them.

## Webhook messages

Choose a [Webhook](webhooks.md) on the export and tick **An export is ready** and **An export failed** on it. The messages are [`export.ready` and `export.failed`](webhooks.md#export-events).

## For whoever runs Ziffr

The job `POST /api/jobs/exports` writes what is due: see [Scheduled jobs](jobs.md). The limits, and whether files may be sent to storage, are set under [Installation settings](../user-guide/29-installation-settings.md#scheduled-exports).

## Related

- The screen in the user guide: [Scheduled Exports](../user-guide/27-connections-and-data.md#scheduled-exports).
- All the ways out: [Ways in and out](ways-in-and-out.md).
