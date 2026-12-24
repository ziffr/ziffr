# Product analytics on hosted Ziffr

Hosted Ziffr (ziffr.net) counts how the product is used, to see where people leave the first steps and whether a Workspace comes back in its second week. Read this to learn what is collected and what never is, or to switch it off; your own Installation sends nothing unless you set it up.

## Turn it off

1. Sign in as an Installation Admin and open the Installation settings, **Usage**.
2. Under **Product analytics**, choose **Off**.

It takes effect within a minute, because each server reads the switch at most once a minute. If the setting cannot be read, nothing is sent. The weekly count is skipped too. Removing `ZIFFR_POSTHOG_KEY` or `ZIFFR_ANALYTICS_SALT` from the settings file also stops everything.

## When anything is sent at all

Ziffr sends nothing unless `ZIFFR_POSTHOG_KEY` and `ZIFFR_ANALYTICS_SALT` are both set. Self-hosted Installations, the demo and previews leave them unset. `ZIFFR_POSTHOG_HOST` is where events go (default `https://eu.i.posthog.com`, the EU cloud; it must start with `https://`). The switch above has an effect only where both are set.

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
| `account_created` | how the person signed in: email, Google or other; no Workspace yet, so no group |
| `first_steps_step_done` | which step: first Metric, who sends, first value, ways in and out |
| `value_submitted` | the way it came in (web, email, Slack, Telegram, Teams, API or Feed) and whether it was for the period asked or the current one; never the value or a note. A value sent by an assistant through the MCP Server arrives as API |
| `prompt_answered` | the way it was answered, and how long it waited: under an hour, under a day, or longer |
| `pack_set_up` | which of Ziffr's own Starter Kits, or the public slug of a signed Marketplace Starter Kit (any other Starter Kit, private, uploaded or made in the Workspace, is "custom"), and how many Metrics it made |
| `connector_connected` | Slack, Telegram, Teams, WhatsApp or Feed |
| `widget_added` | the kind of view |
| `share_created` | to a person, a Group or a View Link, and whether it was on a Metric, a dashboard or a deck |
| `takeaway_opened` | none |
| `comment_posted` | whether on a value, on a Metric or on something else; never the text |
| `action_resolved` | none |
| `mcp_call` | the tool's name from the MCP Server's own list (any other is "other"); counted when the key or token is accepted, whether or not the tool then succeeds |
| `trial_started` | none |
| `trial_ended` | converted, expired or ended early |

Only these events and these details are on the list in code (`packages/core/src/analytics.ts`); anything else is dropped before it leaves.

## What never is

Metric names, values, notes, comments, Findings, titles, email addresses, names, IP addresses and anything a person typed; of a Starter Kit only the public Marketplace slug is sent, never its title or description. A detail is only ever a short fixed word, a number or yes/no.

## Who it is about

A person is a one-way hash of their id with a secret salt that only the server holds, so PostHog cannot read the id and cannot tell it from the one of another Installation. The Workspace is a group (its id only). Events are sent without a person profile and without the address they came from.

A failing or slow PostHog never fails or slows a request: events are sent in the background and given up after two seconds.

## Related

- [Usage figures on your own Installation](usage.md)
- [Running Ziffr yourself](self-hosting.md)
