# Product analytics on hosted Ziffr

Hosted Ziffr (ziffr.net) counts how the product is used, so we can see where people leave onboarding and whether a Workspace comes back in its second week. This page says what is collected and what never is. It matters to self-hosters only because nothing is sent from your Installation.

## Off unless set

Ziffr sends nothing unless `ZIFFR_POSTHOG_KEY` and `ZIFFR_ANALYTICS_SALT` are both set. Self-hosted Installations, the demo and every preview leave them unset, so they send nothing and need no switch. `ZIFFR_POSTHOG_HOST` is the address events go to (default `https://eu.i.posthog.com`, the EU cloud; it must start with `https://`). These are read like the other `ZIFFR_` settings, from your settings file.

## Turning it off

Two ways, either is enough: leave out or remove `ZIFFR_POSTHOG_KEY` (or the salt) from the settings file, or have an Installation Admin switch **Product analytics** to **Off** on the Installation settings page (section Usage). The page's switch is read at most once a minute by each server, so it works within a minute; if the setting cannot be read, nothing is sent. The weekly count is skipped too. The switch has an effect only where the key and the salt are set; elsewhere nothing is sent either way.

## What is sent

Events are sent from the server only, after the change has worked. The browser sends nothing: no script, no cookie, no recording, no page views.

| Event | Extra detail |
| --- | --- |
| `workspace_created` | none |
| `metric_created` | made in the app, or with an Access Key |
| `invitation_sent`, `invitation_accepted` | the Workspace Role; by email or by link |
| `dashboard_created`, `alert_created` | none |
| `snapshot_taken` | by a person, by the clock, or with an Access Key |
| `access_key_created` | how many scopes it has |
| `deck_exported` | pptx or pdf |
| `weekly_active_workspace` | once a week per Workspace whose dashboards, decks or Metrics were opened in the week before: how many opens |

Only these events and these details are on the list in code (`packages/core/src/analytics.ts`); anything else is dropped before it leaves.

## What never is

Metric names, values, notes, comments, Findings, titles, email addresses, names, IP addresses and anything a person typed. A detail is only ever a short fixed word, a number or yes/no.

## Who it is about

A person is a one-way hash of their id with a secret salt that only the server holds, so PostHog cannot read the id and cannot tell it from the one of another Installation. The Workspace is a group (its id only). Events are sent without a person profile and without the address they came from.

A failing or slow PostHog never fails or slows a request: events are sent in the background and given up after two seconds.
