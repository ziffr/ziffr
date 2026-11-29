# 0072 Find a Pack in the Marketplace, and set it up in a new Workspace

**Status:** draft. No tracking issue or tickets are open yet. Builds on specs 0030, 0052, 0059, 0063, 0067, 0068 and 0070, and changes 0070 and ADR 0018 as listed under [Changes to spec 0070 and ADR 0018](#changes-to-spec-0070-and-adr-0018). Screens and Packs read from `main` at `0f8c8eb57`.

## Problem

The Packs page shows Ziffr's built-in Packs and, below them, a second list from the Marketplace: two places for one thing. A Marketplace Pack is found only by search words. A Pack can be set up only into the Workspace a person is in, although a new team or a new purpose often wants its own.

## Decisions (2026-11-29, by the owner)

1. **Wherever the Marketplace connection is on, the Packs page shows only the Marketplace.** No list of built-in Packs. A self-hosted Ziffr without the connection keeps the built-in Packs until the Marketplace is open to everyone. Today it is closed to all but the owner's server.
2. **Packs are easy to find:** search; filters on Business Function, industry, company size and kind of customer (the Pack Audience); and up to 5 tags chosen by whoever publishes a Pack.
3. **`ziffr-operations` and `workspace-usage` are published** with the others.
4. **First Steps takes its ready-made sets from the Marketplace** when connected.
5. **A Pack can be set up into a new Workspace,** made for it, or into the current one.

Kept: **Add a Pack from a file**; installed Packs with their updates and withdrawals; when the Marketplace cannot be reached, a message to check back later, while installed Packs and files keep working.

Everything below the decisions is proposed.

## The Packs page

| | Connection on | Connection off, before the Marketplace is open | Connection off, after |
| --- | --- | --- | --- |
| Find a Pack | The Marketplace only | Ziffr's own (built-in) Packs, as today | A line saying the connection is off (spec 0070) |
| Installed Packs, updates, withdrawals | Yes | Yes | Yes |
| Add a Pack from a file, Export as Pack | Yes | Yes | Yes |

- **Two views** for Owners and Admins: **Find a Pack** (opens first) and **Installed** with its count. A withdrawal or an update shows as a line on both. Members and Viewers see the installed Packs only, as today. Guests and the demo are unchanged.
- **Find a Pack:** a search field, four filters, the results as cards under **From Ziffr** and **Community**, then **Add a Pack from a file**.
- **A card** shows name, version, summary, author, licence, **New creator**, whom it is for, its tags, **Installed, version X**, and **See what it adds**.
- **The preview** is today's: fetched file, signature checked, every item drawn with Sample Data. Its main button is **Use this pack** where the Pack sets something up, else **Add to my Workspace**.
- **Not reachable:** "**The Marketplace is not reachable at the moment.** Please check back later." with **Check again**, and under it **Add a Pack from a file**. The Installed view works. No built-in Packs stand in.
- **Installs recorded as `included`** (made from a built-in Pack) stay. Where the connection is on, their updates come from the Marketplace and the button "Version … comes with this Ziffr" goes. Where it is off, that button stays while built-ins ship.
- The page keeps its Route Tier.

## Search, filters and tags

- **Search** matches name, summary, author and tags.
- **Filters:** one value each for **Business Function**, **Industry**, **Company size** and **Kind of customer**. All chosen filters must fit.
- **A Pack that names nothing** for a chosen filter stays in the results, after those that name it, under **Not limited to your choice**. A Pack that names other values is left out. Without this, **11 to 50 people** would find one Pack of thirteen.
- **Filters start empty.** Ziffr never fills them from the Workspace Profile, so nothing of it is sent. With no search and no filter, the Installation may still order the answer by fit, locally (spec 0052).
- **Tags:** pressing a tag on a card shows the Packs with that tag. One at a time.
- **More than 50 matches:** the page says it shows the first 50 and asks to narrow the search.

### Pack format: tags

- A new optional field `tags` in the manifest, for all three formats: 1 to 5 entries, each 2 to 24 characters (letters of any language, digits, spaces, hyphens), unique ignoring case.
- A file with `tags` must state a `ziffr` minimum of the release that adds them (`TAGS_SINCE`), because an older Ziffr refuses unknown fields. The same rule applied to `audience`.
- Tags are text from a stranger: shown as plain text, checked with the other texts aimed at assistants, never used to build a query by string joining.
- **Export as Pack** gains a **Tags** field.

### What the Marketplace must send and accept

All additions are optional, so no request or answer that works today stops working. The service ships first.

| Contract part | Addition |
| --- | --- |
| Listing (`GET v1/packs`) | `audience` (the parts as in the manifest), `tags`, `firstSteps` (boolean), `topics` (spec 0070) |
| Search request | `ziffr` (the asker's version), `function`, `industry`, `size`, `customer`, `tag`, `firstSteps` |
| Search answer | Applies the filters and the order above **before** the cut to 50 results |
| Updates request | Nothing new; its `ziffr` field decides which version is named |

- **Older Ziffr keeps working.** It ignores listing fields it does not know and sends no new parameter.
- **No version an asker cannot read.** The service names the newest version whose `ziffr` minimum the asker meets. A request without `ziffr` counts as the last release before tags: such an Installation keeps being offered the newest version without them. Publishing a tagged version therefore never removes the older one.
- **Ziffr trusts nothing in a listing.** Unknown audience keys are dropped, not the listing (so the listing schema takes strings, not today's fixed lists, and a key added later does not hide a Pack). Too many or malformed tags are dropped. The signed file decides what the preview shows.

## First Steps

- Connection on: the sets are the signed `ziffr/` Packs the Marketplace marks `firstSteps`, with their topics. The Installation ranks them; the Workspace Profile is not sent. Previewing fetches the file; **Set it up** installs it.
- Not reachable: the message, **Check again** and first **Add my first metric instead**. First Steps can always be finished.
- Connection off: the built-in sets until the Marketplace is open, then spec 0070's screens.
- `ziffr-operations`, `workspace-usage` and `board-meeting` are not marked, as today (spec 0067).

## Set up into a new Workspace

**Use this pack** first asks **Where should it go?**

- **This Workspace** (named), preselected. Today's flow (spec 0068).
- **A new Workspace**, with a name field (required, at most 80 characters, empty at first).

Rules:

1. **Offered** to Owners and Admins, for a Pack from the Marketplace or a built-in one, signed in as a person (not through a Token). Not in the demo. Not for an installed Pack's **Set up**: nothing is carried from one Workspace to another. A chosen file comes later.
2. **Same permission as New workspace**, with the changed trial rule below. Where Ziffr would refuse, the choice is shown unavailable with the reason. The server checks again at **Set it up**.
3. **Nothing is made until Set it up.** Leaving earlier leaves nothing behind.
4. **At Set it up,** in this order: check the person may make a Workspace; fetch the file and check its signature; check it fits the new Workspace's limits (each trial Workspace has its own; the 36 Metrics of `ziffr-operations` exceed a trial's 25); make the Workspace; switch the person into it; install; set up. A failed check makes nothing.
5. **Half-finished:** if a later step fails, the Workspace and what was made stay, and **Try again** continues in that Workspace, making only what is missing (spec 0068). It never makes another one. On hosted Ziffr it already counts among the trial's three.
6. **Nothing carries over:** no people, Metrics, Themes, Packs or settings. The person is its Owner and only Member, so Packs that need an Owner work. Time zone, currency and week start come from the browser, shown with **Change**, as in First Steps. It gets the starter Theme like any new Workspace. First Steps does not start.
7. **From a Practice Workspace** the new Workspace is a real one, under the same rules.

Today, for reference: any signed-in person makes a Workspace with **New workspace**. On hosted Ziffr it is a trial, and anyone who already belongs to a Workspace is refused. Self-hosted has no limit unless the operator allows one default-limit Workspace per person.

### Changed trial rule: three Workspaces in a trial

Where an Installation offers trials, one trial may hold **three Workspaces**. It changes the one-per-person rule of specs 0021 and 0040, for **New workspace** everywhere, not only for Packs.

- The Owner of a Trial Workspace may make two more. All three **end at the same moment**: a new one takes the end date of the person's running trial (30 days after it started on ziffr.net). Nobody gains free time.
- Each has its own Trial Limits and reaches only what a trial reaches. Each counts towards the Installation's cap on trials.
- Counted under the same database lock as today (`create_trial_workspace`): the person's Trial Workspaces that have not ended, as Owner. Deleting one frees its place; the end date never moves.
- Refused as today: someone who belongs to a Workspace but owns no running trial (an invited person, or a Member of a full Workspace). Owners of full Workspaces on hosted Ziffr are decided with billing.
- An ended trial does not make room for a new one.

## Changes to spec 0070 and ADR 0018

| Where | Said | Now |
| --- | --- | --- |
| 0070, screens | Built-in Packs leave the page only when they are removed | Hidden at once wherever the connection is on |
| 0070, "Off" screens | The connection-off block | Applies after the Marketplace is open; before that, off shows the built-ins |
| 0070, ticket 3 (default on, upgrade connects) | After tickets 1 and 2 | Also **only once the Marketplace is open to everyone**: earlier, upgraded servers would lose their built-ins and see "not reachable" |
| 0070, tickets 5 and 7 (a server setting, hosted turns it on) | First Steps switched separately | The connection is the switch; ticket 7 goes |
| 0070, ticket 6 | `included` updates with the tests | Moves earlier, with the Packs page |
| 0070, contract | Audience, topics, First Steps mark | Also tags, filters and the asker's version |
| 0070, open question 7 | Publish the operator Packs too? | Decided: yes |
| ADR 0018 | Releases ship the Packs inside the app until the Marketplace runs with the same Packs | Still so, but they are **shown** only where the connection is off. The decision itself stands |

An Installation that turned the connection on but is not yet admitted sees "not reachable". The release note says: switch it off to get the built-in Packs back.

## Order of work

None of these tickets is opened.

**Can ship before the Marketplace is open** (takes effect only where the connection is on):

| # | Ticket | Blocked by | Done when |
| --- | --- | --- | --- |
| 1 | Pack format `tags`, Export as Pack field, the contract additions and the stand-in | none | Old and new answers pass the checks; an older reader accepts the new listing |
| 2 | Marketplace service: the new fields, filters and version rule (its own repository) | 1 | Passes the public contract's checks |
| 3 | Publish all thirteen Packs, with audience, tags and First Steps marks | 2 | The owner's server lists thirteen and installs each |
| 4 | **Use this pack** for a Marketplace Pack | 1 | The guided set-up runs from a signed file and installs at **Set it up** |
| 5 | Packs page: Marketplace only when connected, two views, not-reachable state, `included` updates, first list loaded without a press | 3, 4 | Each table cell above, in a browser at 390 and 320, light and dark |
| 6 | Search filters and tags on the page | 1, 5 | Filter and tag tests; nothing of the Workspace Profile in any request |
| 7 | First Steps from the Marketplace when connected | 3, 4 | Connected, unreachable and off, each finishable |
| 8 | Three Workspaces in a trial (security review; add-only migration) | none | Database tests for every rule under "Changed trial rule", also two requests at once |
| 9 | Set up into a new Workspace (security review) | 8; none else for built-ins; 4 for Marketplace Packs | Database tests for every rule above, including trials and retry |

Ticket 5 must not merge before tickets 3 and 4: a connected server running `main` would otherwise lose Packs or the guided set-up.

**Waits until the Marketplace is open to everyone:** connection on by default and the upgrade that connects (0070, tickets 2 and 3); the off screens; removing the built-in Packs (0070, ticket 8, behind its gate).

## A fault seen today (note only)

On next.ziffr.net the Marketplace cards appeared only after pressing **Search**, although `settings/packs/marketplace.tsx` searches on opening.

- **The code:** an effect on mount calls `search("")`, which runs a server action inside `useTransition`. The first list so depends on a transition that nobody's input follows.
- **Likely cause, not reproduced:** the lost wake-up that `patches/next@15.5.29.patch` addresses (#1335, #1351; facebook/react#36134). Next.js holds such a transition while the action's answer arrives; if React drops the wake-up, nothing is drawn until another update, here the press on **Search**.
- **To check:** whether the build that showed it had the patch. If it did, the patch does not cover this path.
- **Suggested in ticket 5:** load the first list with the page on the server, with a short time limit, so no effect is needed. Try it in a built app, not only in development.

## Words, threats and guide (change with the tickets)

- **Pack Tag** (new): one of up to five words a publisher gives a Pack so people can find it. Not a Tag, which a Workspace puts on its Metrics. _Avoid_: Category, label, keyword, hashtag.
- **Pack Audience:** ranking still hides no Pack; a filter a person chooses narrows the list.
- **Pack:** where the connection is on, Packs come from the Marketplace or a file.
- **Threat model:** boundaries 16 and 17: the chosen filters, tag and Ziffr version now travel with the search words; listing audience and tags are untrusted; a new path makes a Workspace.
- **User guide:** Packs (19), First Steps, "Starting a Workspace" (16).

## Out of scope

Paid Packs; choosing several values in one filter; a list of all tags; copying people or settings into the new Workspace; billing, and more Workspaces for paying customers.

## Decided by the owner (2026-11-29)

1. **Hosted Ziffr:** three Workspaces in a trial, all ending together (above).
2. **Filters:** a Pack that names nothing for a filter stays in the results, listed after those that name it.
3. **Who is offered a new Workspace:** Owners and Admins. On a trial, only its Owner can make one.
4. **When it is made:** at **Set it up**.
