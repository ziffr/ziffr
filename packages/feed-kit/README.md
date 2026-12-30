# @ziffr/feed-kit

Write a [Ziffr](https://github.com/ziffr/ziffr) Feed: a small program that brings values for some Metrics from another system (a CRM, a data warehouse, a help desk) into Ziffr on a schedule. Use it when the numbers already live in a system you can query, so that nobody types them.

You say how to fetch one period's value. The kit asks Ziffr which periods are current or still missing, fetches them and records them. MIT licensed, Node 20 or later. Publish your Feed however you like: free, paid or closed.

## Set up the Feed in Ziffr

1. As an Owner or Admin, open **Connections → Coming in → Feeds** and create a Feed.
2. Create a Feed Key for it and copy the key. It is shown once.
3. On each Metric the Feed should fill, its owner adds the Feed under **Who submits** on the Metric's **Description** tab.

## Write the Feed

Install the kit:

```sh skip="installs a package"
npm install @ziffr/feed-kit
```

Describe each Metric by its slug, the last part of the Metric's address, with a `fetch` function:

```js skip="a Feed for a CRM that is not there"
// crm.feed.mjs
import { defineFeed } from "@ziffr/feed-kit";

export default defineFeed({
  name: "CRM",
  metrics: {
    // The Metric's slug, as Ziffr shows it in the Metric's address.
    "deals-won": {
      // period: the period's first day (YYYY-MM-DD); periodEnd: the day after its last; current: still running.
      fetch: async ({ period, periodEnd }) => {
        const res = await fetch(`https://crm.example.com/api/deals?won_from=${period}&won_to=${periodEnd}`, { headers: { authorization: `Bearer ${process.env.CRM_TOKEN}` } });
        const deals = await res.json();
        // A number, { value, breakdown: [{ label, value }] }, or null when there is no value yet.
        return { value: deals.length, breakdown: countBy(deals, "region") };
      },
    },
  },
});
```

`fetch` returns a number, or `{ value, breakdown, note }` (`note` is a Value Note of at most 1,000 characters), or `null` when there is no value yet.

## Run it

Run the Feed from cron, a GitHub Action, a container or anywhere else:

```sh skip="needs a Feed Key and the CRM Feed above"
export ZIFFR_URL=https://ziffr.example.com ZIFFR_FEED_KEY=zk_...
npx ziffr-feed run crm.feed.mjs --dry-run       # shows what it would send
npx ziffr-feed run crm.feed.mjs --backfill 24   # also fills the 24 periods before this one where they are empty
```

`--json` prints the report as JSON.

## Run it from your own code

```ts skip="needs the CRM Feed above"
import { runFeed, summary } from "@ziffr/feed-kit";
import feed from "./crm.feed.mjs";

const report = await runFeed(feed, { backfill: 3, log: console.error });
console.log(summary(report)); // "CRM: sent 4 values: 1 recorded, 3 imported, 0 awaiting Approval, 0 locked, 0 refused."
```

The report lists the items sent, Ziffr's result for each, the periods that had no value yet, failed fetches, and slugs Ziffr does not list for the Feed: either the Feed is not a Submitter of that Metric yet, or its API Source is off.

## What a run does

- **It fetches the current period** of each Metric every time, since its value may still change, and **each earlier period that is still empty**, up to `--backfill N` periods back. Ziffr says which period is current, so the Feed counts periods as Ziffr does wherever it runs.
- **Quarterly and yearly Metrics** get one fetch per quarter or year, from its first day to the day after its last. Quarters and years start from the Workspace's fiscal year start, which `GET /api/v1/feed` names as `year_start_month`; `periodStart(day, period, yearStartMonth)` gives the period a day falls in.
- **It keeps no state.** The periods Ziffr already has are the state, so you can run it as often as you like.
- **It records nothing twice.** Each batch carries an idempotency key made from the Feed and its values, so a repeated run with the same values replays Ziffr's first answer.
- **Imports skip the Unusual Value check.** A value for a past period that had none is an Import: Ziffr records it without asking for Approval and marks it as imported. The current period is checked as usual.
- **One failure stops nothing else.** A fetch that throws is reported and the rest are sent. The command exits with 1 when a fetch failed or Ziffr refused a value, so your scheduler notices.
- **Your secrets stay with you.** Only values and Breakdowns (and the notes you return) go to Ziffr. Keep the other system's credentials in the environment where the Feed runs.

A source may also set `settle: n`, for figures that are not final at once: the current period and the n − 1 before it are then neither fetched nor sent. The newest settled periods (`lookBack`, 3 unless set) are filled where they are empty, even without `--backfill`. A period that has a value is never fetched again.

## Limits

| Limit | Amount (counted over all of a Feed's keys) |
| --- | --- |
| Calls | about 60 a minute |
| Values recorded | 10,000 a day |
| Values per call | 500; the runner sends past values 100 at a time and waits out a 429 |

## Related

- [Feeds guide](https://github.com/ziffr/ziffr/blob/main/docs/guides/feeds.md): n8n, the SQL Feed and the errors.
- [`@ziffr/feed-sql`](../feed-sql/README.md): a ready Feed for SQL databases, with no code.
