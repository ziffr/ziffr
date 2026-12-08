# 0095: Connectors by direction, calmer settings

Status: accepted

## Why

How data gets in and out lives in two places (Connectors and Settings → Programs), pages that belong to one person sit among the Workspace's, and the pages are full of forms and paragraphs before anyone asked for them.

## What changes

### Connectors has three tabs

Each tab is one card of rows: a name, a short status, a chevron. No form, code, checkbox or paragraph on a tab; those are on the page behind the row, which has one title, at most two sentences and "new" forms behind a button.

- **Apps** (was Channels): one row per chat app and email, with its status and "Set up" or "Manage".
- **Coming in** (was Sources and Send values, plus Feeds): Replies from people, Your form links, Feeds, Send from a program, What arrived.
- **Going out** (was Outbox and Who gets what, plus Webhooks): Messages to people, Release Lists, Webhooks, Access Keys (every key of the Workspace), Links that show data (View, Calendar and Spreadsheet Links).

### Settings

Three groups, no "Programs": **Workspace** (General, Workspace Export; Plan and billing stays under the person's menu, where it already is), **Design and content** (Themes, Library, Tags, and Packs where it is not in the sidebar), **Records** (Changes, Usage, Audit log). Retention is a section of General without a row of its own.

### Your settings

**Access Keys** is a person's own page: make and manage your own keys.

### Cross links

Where a subject has two sides, each links the other: your keys and all keys; your Webhooks and the Workspace's.

## Rules

- Nobody sees or changes more than before: every page and row keeps the role check it has today, in the core.
  The one exception, decided by the owner for ticket 3: Owners and Admins see that each live View Link exists, with its
  maker and end date, and can revoke it (one on an Owner's dashboard or deck only an Owner). Names and labels stay as
  hidden as on the Content page; Access Keys, Members, Guests and the demo get nothing.
- Guests keep what they had: linking their own chat accounts and their Outbox.
- Old addresses redirect.

## Tickets

1. The new arrangement: tabs, rows, pages behind them, Settings groups, Access Keys, redirects, search.
2. User guide and in-app help for the new places.
3. View Links under Going out: every live View Link of the Workspace for Owners and Admins, with revoke.
