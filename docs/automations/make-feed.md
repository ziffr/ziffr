# Send values from Make to Ziffr (Automation Template for a Feed)

One Make blueprint with the Ziffr side done: a scenario that sends one number to a [Feed](../guides/feeds.md) through an HTTP module. It is an [Automation Template](../../GLOSSARY.md): a file you import into your own Make; Ziffr never runs it and the Feed Key it sends with is not in the file. In Ziffr, **Connections → Coming in → Send values → Templates → Make** downloads it with this Ziffr's address and your Metrics' slugs already in it. The steps below are the same ones the app shows after the download, and the same ones it emails you when you press **Email me these steps**.

## Set up



<!-- steps:start make/send-values (written from template-steps.json by scripts/automation-templates/steps-docs.mjs: change the steps there) -->

1. In Ziffr open **Connections, Coming in, Feeds** and make a Feed Key for your Feed, with an end date within a year. Copy it at once: Ziffr shows it only once, and it is never in the file.
2. Your Feed is already a Submitter of `metric-slug` if you got this file from Ziffr. If you took it from the docs, open each Metric, then **Who submits**, and add the Feed.
3. In Make create a scenario, open the three dots menu and choose **Import Blueprint**, then pick `ziffr-make-send-values.blueprint.json`.
4. Add the module that reads your system in front of the **HTTP** module. The file sends to `https://your-ziffr.example`.
5. In the **HTTP** module put your Feed Key after `Bearer ` in the Authorization header (or keep it in a Make keychain, never in a shared scenario).
6. In the body replace each `REPLACE-WITH-NUMBER` with the number from the module before it. The slugs in the body are `metric-slug`. Until you do, the body is not valid JSON and a run records nothing.
7. Run the scenario once, then switch it on and choose its schedule.

On the first run, watch for:

- The HTTP module answers 200 and its result lists one item for each figure.
- In Ziffr each Metric shows its value, with the source "Feed".
- An answer 401 means the Feed Key is wrong, ended or revoked. An answer 400 names the field that is wrong, often a number that is still `REPLACE-WITH-NUMBER`.
- An answer `not_found` or `source` means the Feed is not a Submitter of that Metric: check **Who submits**.

<!-- steps:end -->

