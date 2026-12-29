# Usage: seeing how your Installation is used, in Ziffr

You can put daily totals about your Installation (Workspaces, people, active use, values by Source, calls) on a dashboard, like any other numbers. Do this when you run Ziffr for others and want to see whether they use it, or when an Owner wants to follow how their own Workspace is used.

The figures are counts. They never name a Workspace, a Metric or a person. With fewer than three Workspaces on the Installation there are no breakdowns at all, so a small Workspace is never visible through a total. The Installation settings page shows the last 30 days before you set up anything.

The program that brings the totals in, the **Usage Feed**, is a [Feed](feeds.md) in this repository (`packages/feed-usage`, MIT). It does nothing until you set it up, and it calls no address you did not name ([spec 0031](../specs/0031-usage-and-dogfood.md)).

## With one button

Example: Sam, an Installation Admin at Northwind, wants the Installation's totals as Metrics.

1. Open **Workspace → Settings → Usage** (<https://app.ziffr.net/settings/usage> on the hosted service, `/settings/usage` on your own).
2. Press **Set up Ziffr operations**. Ziffr asks for your second factor where that is switched on.

Ziffr makes your own Workspace **Your Ziffr** (or takes up the one the server made), opens it and shows the dashboard **Ziffr operations**, whichever Workspace you pressed the button in. Ziffr installed the Starter Kit (36 Metrics, one dashboard and the deck template Weekly Ziffr operations review), filled the last 30 days from the totals it had counted, and adds yesterday's every night. You need no key and no program. Until the first totals are counted, the Metrics say "No values to show yet".

With Docker, the server can do this without a click: see [Set up Ziffr operations](self-hosting.md#8-set-up-ziffr-operations-optional).

**Set up Workspace usage** does the same for one Workspace's own figures, for its Owners and Admins. Values and views reach back up to 30 days where they were counted. Figures that describe a state, such as the number of Metrics, start with yesterday, because they are not stored by day.

Rules:

- **Your Ziffr** does not count towards the Organisation's Workspace limit, and the operations Metrics the button makes do not count towards any Metric limit or price. Metrics you add there count as usual. Only this set-up (the button or the server command) makes such a Workspace: naming a Workspace "Your Ziffr" does not. It stays one only while at least one of its Owners is an Installation Admin; after that its Metrics count as usual. Setting up again (after you deleted the Feed, say) takes up the Metrics that are already there.
- There is one set-up per Installation. If it is filling another Installation Admin's Workspace, the card says so; ask them to invite you. A set-up made earlier in another Workspace stays where it is and counts as before.
- The Metrics are private to you until you share them. Nothing is sent to anyone.
- The Feed (named "Ziffr operations" or "Workspace usage") takes no Feed Key.
- The Installation's figures stay with Installation Admins. If an operations Metric passes to anyone else (you are removed, you delete your account, or you hand it over), its recorded values are deleted, with the Snapshots that show them.
- Filling stops when you no longer have the role (for Ziffr operations: are no longer an Installation Admin), are blocked, the Workspace's trial has ended, or the Feed is deleted under **Workspace → Connections → Coming in**.
- Consider leaving that Workspace out of every figure (step 3 below), or it counts itself.

## Set it up by hand

Do this when your numbers are on another Installation than the one you count, or when you want to run the program yourself.

1. **Make a Feed.** In the Workspace that should hold the numbers, open **Workspace → Connections → Coming in → Feeds**. Under **New Feed**, type "Ziffr usage" as the **Name** and create it. Then press **Make a key** and copy the Feed Key. It is shown once.
2. **Make a Usage Key.** Open the Installation settings, **Usage**, and press **Make a Usage Key**. Copy it. It is shown once.
3. **Leave the operations Workspace out.** On the same page, under **Workspace left out**, choose that Workspace (you must own it) and press **Save**. Otherwise its own Metrics, values and Feed calls are in the totals.
4. **Make room.** The figures are 36 Metrics and count towards the [Workspace Limit](self-hosting.md#limits-per-workspace). If the Workspace has a lower limit, give it one of its own.
5. **Install the Starter Kit.** Open **Workspace → Starter Kits**, press **Import from file** and pick `packs/ziffr-operations.pack.json` from this repository. Tick **I add a file the Marketplace did not check.** and press **Use this Starter Kit**.
6. **Connect the Feed.** On the **Installed** tab, open the **…** menu on the "Ziffr operations" card, then press **Choose parts yourself**. Tick the Metrics, choose **Values come from the Feed** and your Feed, tick the dashboard "Ziffr operations", and finish the set-up. The Feed becomes the Submitter of every Metric, so nobody is asked for these numbers.
7. **Give the program the keys.** With Docker Compose, add them to the settings file next to `compose.yml` and run `docker compose up -d` again:

```sh skip="settings with placeholder keys"
ZIFFR_USAGE_KEY=zu_...
ZIFFR_USAGE_FEED_KEY=zk_...
```

Both keys are needed. With one missing nothing runs and nothing is sent.

By default the program reads from this Installation and sends to this one. To send to a Workspace on another Ziffr, name each address:

```sh skip="settings with placeholder keys"
ZIFFR_USAGE_SOURCE_URL=https://ziffr.example.com   # the Installation whose figures are read
ZIFFR_USAGE_FEED_URL=https://app.ziffr.example     # the Installation that holds your Workspace
```

The first run fills in what the daily totals already hold.

You can also make the Metrics yourself instead of steps 5 and 6. Give each the slug listed under [The figures](#the-figures), the period Day and the Feed as Submitter, and set no Due Date for the Feed.

To look at the totals yourself, send the Usage Key with a request. It answers with one entry per day:

```sh skip="needs a Usage Key"
curl -H "Authorization: Bearer $ZIFFR_USAGE_KEY" https://ziffr.example.com/api/v1/installation/usage
```

## How it runs

- **Docker Compose:** the clock starts the program every day at 05:00 UTC, after the totals are counted (04:40 UTC), and fills the last week. It logs one summary line and the exit code. The keys are written to the clock's own settings file only.
- **Any other cron:** run `ziffr-feed-usage run --backfill 7` from this repository's package, with the same settings in the environment. `--dry-run` shows what it would send.
- **Safe to repeat.** A repeated run sends the same figures and records nothing twice.
- **Absent is absent.** A figure the Installation leaves out gets no value. It is never recorded as zero.
- **Events and states.** Events in a day (signups, values by Source, calls, views) are added up over the Metric's period. States (Workspaces, people, Metrics) take the period's last day.

## Your own Workspace's figures

An Owner or Admin can have the figures of their own Workspace as Metrics, without an Installation Admin. **Set up Workspace usage** under [With one button](#with-one-button) is the easy way. To run the program yourself instead:

1. In the Workspace, open **Workspace → Connections → Coming in → Feeds**, create a Feed (for example "Workspace usage") and press **Make a key**.
2. In your own settings, open **Access Keys** and make a key with **Read usage figures**. Only Owners and Admins can; it is never offered to an assistant.
3. Import `packs/workspace-usage.pack.json` under **Workspace → Starter Kits** (18 Metrics), then use **Choose parts yourself** with the Feed as Submitter. Tick fewer Metrics if you want fewer.
4. Run the program from any cron:

```sh skip="needs Usage Feed keys and the Feed program"
export ZIFFR_USAGE_ACCESS_KEY=zk_...   # the key with "Read usage figures"
export ZIFFR_USAGE_FEED_KEY=zk_...     # the Feed Key
export ZIFFR_USAGE_FEED_URL=https://ziffr.example.com
ziffr-feed-usage run --workspace --backfill 7
```

Both keys are needed. The Docker clock does not start this mode.

The slugs are `workspace-` plus the figure's name with hyphens.

| Kind | Figures |
|---|---|
| Events, added up over the period | `workspace-values`, `workspace-values-web`, `-email`, `-slack`, `-telegram`, `-api`, `-feed`, `-mcp`, `workspace-views-dashboards`, `workspace-views-decks`, `workspace-views-metrics` |
| State, as of the run (recorded for the day before) | `workspace-metrics`, `workspace-metrics-without-values`, `workspace-metrics-not-opened`, `workspace-dashboards-not-opened`, `workspace-decks-not-opened`, `workspace-submitters-without-values`, `workspace-archive-suggestions` |

What these figures leave out:

- They count only what the key's creator can see. A Workspace Role grants no Metric.
- They are counts, never who looked and never a name.
- While fewer than three people are in the Workspace, values, views and Submitters are left out, also for days before the third person joined.
- What is not opened is left out until Ziffr has counted for 90 days. Days before counting began have no view figures.
- A figure left out is absent, never zero. States are not rebuilt for the past: they start with the first run.

## When the Installation is down

If the Installation cannot be reached at 05:00 UTC, the run fails, is logged, and that day has no figures. The next run fills in the days the daily totals hold, and counts of events are rebuilt from the tables. A missed day's API calls, MCP calls and views cannot be rebuilt. Nobody is asked for a missing number.

If the run says "did not accept the Usage Key", the key was revoked or mistyped. Make a new one in the Installation settings and put it in the settings.

## The figures

| Kind | Slugs |
|---|---|
| State, at the end of the day | `workspaces`, `workspaces-trial`, `workspaces-free`, `workspaces-paid`, `people`, `people-active-7d`, `workspaces-active-7d`, `metrics`, `metrics-archived`, `dashboards`, `widgets`, `decks`, `workflows`, `feeds`, `packs-installed` |
| Events, added up over the period | `workspaces-created`, `trials-started`, `trials-kept`, `trials-closed`, `sizes-booked`, `workspaces-deleted`, `signups`, `values-web`, `values-email`, `values-slack`, `values-telegram`, `values-api`, `values-feed`, `values-mcp`, `values-derived`, `api-calls`, `feed-calls`, `mcp-calls`, `emails-sent`, `views-dashboards`, `views-decks`, `views-metrics` |

The API answer (`GET /api/v1/installation/usage`) also carries `starter_kits_installed` and `starter_kits` (the Starter Kits held by at least three Workspaces) as copies of `packs_installed` and `packs`. Both names work.

The split figures (`workspaces-trial`, `workspaces-free`, `workspaces-paid` and the `values-` ones) arrive only where at least three Workspaces are behind them.

## What a zero means

Apart from the splits left out as described above, a figure counts what happened in this Installation that day, so zero means none. Values worked out by a formula are not counted: they are read, never recorded.

## Related

- [Running Ziffr yourself](self-hosting.md)
- [Jobs](jobs.md)
- [Feeds](feeds.md)
