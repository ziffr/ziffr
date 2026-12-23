# Scheduled Exports

A **Scheduled Export** writes chosen Metrics and their values to files on a schedule, for a BI tool or a warehouse to load. An Owner or Admin sets it up under **Connections → Going out → Scheduled Exports**; the [user guide](../user-guide/16-workspace-settings.md#scheduled-exports) describes the screen.

![The list of Scheduled Exports: two exports with their schedule, format and last run, and the button New Scheduled Export](images/scheduled-exports-list.png)

![The form New Scheduled Export: name, Metrics to choose, format, schedule, time zone and Webhook](images/scheduled-exports-form.png)

## What a run holds

Each run is numbered and is a full copy of the recorded values, so corrections and deletions come through. It holds only what every Member of the Workspace may see; a Metric they may no longer see, or an archived one, is left out and counted in the manifest.

![The page of one Scheduled Export: the button Run now and three ready runs, each with its size, rows and how long its files are kept](images/scheduled-exports-detail.png)

| File | Holds |
| --- | --- |
| `values.csv` or `values.json` | One line per value |
| `metrics.csv` or `metrics.json` | One line per Metric in the run |
| `manifest.json` | Format version, export id, run number and time, row counts, size and SHA-256 of each file, the Metrics left out. Written last. |

A run is at most 50 MB and its files are kept 48 hours, unless whoever runs this Ziffr set other limits. A run that is too large fails; nothing is cut short. A Workspace has at most 10 Scheduled Exports. A [Workspace Export](../user-guide/16-workspace-settings.md#workspace-export) does not carry them.

## Getting the files

- **Ziffr sends them** to S3-compatible storage or an SFTP server. Each run gets a folder of its own; when `manifest.json` is there, the run is complete. A failed upload is tried again until the files expire.
- **A program fetches them** through the [API](api.md#scheduled-exports) with an Access Key that may only fetch this export.

## Being told

Choose a [Webhook](webhooks.md) on the export and tick **An export is ready** and **An export failed** on it. The messages are [`export.ready` and `export.failed`](webhooks.md#export-events). With n8n, [this workflow](../automations/exports.md) fetches a run as soon as it is ready and checks every file.

## For whoever runs Ziffr

The job `POST /api/jobs/exports` writes what is due ([Scheduled jobs](jobs.md)). The limits, and whether files may be sent to storage at all, are set under [Installation settings](../user-guide/18-installation-settings.md#scheduled-exports).
