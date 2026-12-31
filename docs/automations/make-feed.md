# Send values from Make to Ziffr (Automation Template for a Feed)

With this Make blueprint you send a number from Make into a Ziffr Metric. Use it when your numbers already pass through Make.

A blueprint is a file you import into your own Make. It sends through a [Feed](../guides/feeds.md) with an HTTP module. Ziffr never runs it. The file in this guide holds no Feed Key; one downloaded in Ziffr with a new key holds it.

<!-- tried:start make/send-values (written from feed-templates.json by scripts/automation-templates/steps-docs.mjs: change the trial there) -->

Not yet tried against a real account. It is tested against recorded answers only.

<!-- tried:end -->

Northwind example: a scenario reads the number of open support tickets from the help desk and sends it to the Metric `support-tickets`. The blueprint sends no period, so the number is recorded for the Metric's current period: run in December, it lands in December.

## Set up

1. In Ziffr, [create the Feed](README.md#set-up-a-feed-in-ziffr) and add it under **Who submits** of each Metric.
2. Download the blueprint. Open your Feed under [**Connections → Coming in → Feeds**](https://app.ziffr.net/connectors/coming-in/feeds) and its **Send values**, choose the **n8n / Zapier** tab, press **Templates** and switch to **Make**. Tick the Metrics, choose the Feed and press **Download** next to **Send values to a Feed**. The file comes with your Ziffr's address and your Metrics' slugs in it.
3. Follow the steps below. The app shows the same steps after the download, and emails them when you press **Email me these steps**.

<!-- steps:start make/send-values (written from template-steps.json by scripts/automation-templates/steps-docs.mjs: change the steps there) -->

1. In Ziffr open **Connections, Coming in, Feeds** and make a Feed Key for your Feed, with an end date within a year. Copy it at once: Ziffr shows it only once. The files in these guides hold no key; an n8n or Make file downloaded in Ziffr with a new key holds it already.
2. In Make create a scenario, open the three dots menu and choose **Import Blueprint**, then pick `ziffr-make-send-values.blueprint.json`.
3. Add the module that reads your system in front of the **HTTP** module. The file sends to `https://your-ziffr.example`.
4. In the **HTTP** module put your Feed Key after `Bearer ` in the Authorization header (or keep it in a Make keychain, never in a shared scenario).
5. In the body replace each `REPLACE-WITH-NUMBER` with the number from the module before it. The slugs in the body are `metric-slug`. Until you do, the body is not valid JSON and a run records nothing.
6. Run the scenario once, then switch it on and choose its schedule.
7. In Ziffr press **Check my setup** under your Feed, or open https://your-ziffr.example/connectors/coming-in/feeds?check=your-feed-id. It lists every Metric as ready, and says what to open and change for one that is not (for example to add the Feed under **Who submits**).

On the first run, watch for:

- In Ziffr, **Check my setup** lists every Metric as ready; the Feed's last call shows `changed`.
- The HTTP module answers 200 and its result lists one item for each figure.
- In Ziffr each Metric shows its value, with the source "Feed".
- An answer 401 means the Feed Key is wrong, ended or revoked. An answer 400 names the field that is wrong, often a number that is still `REPLACE-WITH-NUMBER`.
- An answer `not_found` or `source` means the Feed is not a Submitter of that Metric: check **Who submits**.

<!-- steps:end -->

## When a number is missing

Ziffr can call Make when the number has not arrived by its Due Date: add a Webhook with the event **A number is missing after its Due Date** (`value.missing`) and see [Run a Feed again](run-feed-again.md#make-and-zapier).

## Start it by a call

The blueprint runs on the schedule you choose in Make. To start it by a call as well ("Ziffr asks"), add a second scenario or replace the schedule with **Webhooks, Custom webhook**, switch on **Get request headers**, and put a filter right after it: header `authorization` equals `Bearer ` and a long random key of your own. Without the filter anyone who learns the address can start the scenario. Make cannot check Ziffr's Webhook signature in a filter, so use the key. Keep the address and the key to yourself.

## Related

- [Zapier guide](../guides/zapier.md)
- [Connect any system to Ziffr](../guides/connect-any-system.md)
