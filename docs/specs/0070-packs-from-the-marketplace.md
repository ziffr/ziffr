# 0070 Packs come from the Marketplace

**Status:** draft. Not for release 0.21.0. No tracking issue or tickets are open yet. Needs spec 0059, step A, live. Builds on specs 0030 and 0059; changes parts of earlier specs, listed under [Changes to earlier specs](#changes-to-earlier-specs). The decision to ship no Packs is in [ADR 0018](../adr/0018-ziffr-ships-no-packs-and-connects-to-the-marketplace-by-default.md).

## Problem

Ziffr's own Packs are part of each release (spec 0052). A better or a new Pack therefore waits for a release, and every release carries them all. Ziffr also cannot tell how many self-hosted Installations exist.

## Decisions (2026-11-28, by the owner)

1. **Ziffr ships no built-in Packs.** Packs come from the Marketplace, on self-hosted Ziffr too.
2. **Installing a Pack from a file stays for everyone**, so a company can share private Packs on a file share, and a server without internet access can use a file downloaded elsewhere. Exporting a Pack publishes nothing.
3. **The Marketplace connection is on by default, openly.** Setup says so and one switch turns it off. Beyond what the Pack requests need, only a random Installation ID and the Ziffr version are sent, daily, so Ziffr can count self-hosted Installations roughly. It is documented for operators. It gives a count and no control over anyone's server.
4. **When the Marketplace cannot be reached**, the person sees a page saying that the Marketplace is not reachable at the moment and to check back later.
5. **Nothing of this goes into release 0.21.0.** Built-in Packs are removed only after the Marketplace is live and has run reliably.

Everything below that goes further than these five is proposed. The choices to confirm are under [Open for the owner](#open-for-the-owner).

## What exists today

Checked on 2026-11-28 against `main` at `544c2e0f5`.

| Part | Today |
| --- | --- |
| Built-in Packs | Thirteen files in `packs/`, written into `included-packs.generated.ts` by `scripts/generate-included-packs.mjs`. The draft pull request #1410 adds three for private use |
| Who needs them | The Packs page (**Ziffr's own Packs**), First Steps (`first-steps-sets.ts`), Use this pack (`pack-start.ts`, `{ included }`), ranking (`included-packs.ts`, `pack-ranking.ts`), made-up numbers (`practice-relations.ts`), the voucher line (`pack-voucher.ts`), and many tests |
| Connection | Off unless `ZIFFR_MARKETPLACE` is on, in the environment or the Installation Settings |
| Requests | Search, one version's file, and which installed Marketplace Packs have updates. The last is asked at most daily, only when an Owner or Admin opens the Packs page and such a Pack is installed. No scheduled job |
| Installation ID | None |
| The Marketplace | Not running: `marketplace.ziffr.net` did not resolve on 2026-11-26, and Ziffr ships no Marketplace Key (spec 0059) |

## The connection

### Its three states

| State | Meaning | What is sent |
| --- | --- | --- |
| **On** | Chosen on the setup screen or in the Installation Settings, or `ZIFFR_MARKETPLACE=on` | The requests below |
| **Off** | Chosen, or `ZIFFR_MARKETPLACE=off` | Nothing |
| **Not chosen yet** | Nobody has been told | Nothing. Screens read as for Off, and Installation Admins are asked |

The environment wins over the page, as for every Installation Setting. An empty value counts as unset. Today empty means off, so the upgrade notes say it.

### A new Installation

- The step where the first Installation Admin claims the Installation says what the connection does, in these words or close to them: "Ziffr gets ready-made Packs from the Marketplace. Once a day it also sends a random number for this server and the Ziffr version, so we can count how many servers run Ziffr. Nothing about your people or numbers is sent." A switch, **Connect to the Marketplace**, is on. Finishing the step saves what the switch shows.
- **Nothing is sent before that step is finished**, or before the environment says `on`.
- An Installation set up only through its environment never shows the step. With `ZIFFR_MARKETPLACE` unset it is **Not chosen yet**: its Installation Admins see the same text and switch on their next visit, and the server log and the self-hosting guide name the variable.

### An existing Installation, after the upgrade

**It is never connected by the upgrade.**

- An add-only migration marks an Installation that already has an Installation Admin, or a Workspace besides the demo, as **Not chosen yet**. One that had chosen on or off, on the page or in the environment, keeps that choice. Keeping **On** adds the daily count, so such an Installation shows the new text once, with the same switch; the count starts only after an Admin has seen and confirmed it. With `ZIFFR_MARKETPLACE=on` in the environment, the count is not sent until an Admin confirms or the operator sets `ZIFFR_MARKETPLACE_COUNT=on`.
- Installation Admins see a notice until they choose: the text above and two equal buttons, **Connect** and **Keep off**. Neither is preselected.
- An Installation without an Installation Admin stays **Not chosen yet**. Its Packs page says to ask whoever runs this Ziffr.
- The release notes, the self-hosting guide and one server log line at start say it.
- Hosted Ziffr sets both variables in its environment, as its operator.

### What is sent

All requests go from Ziffr's server, never a browser, to the Marketplace address, over https, under the rules of threat model boundary 17.

| Request | When | What it holds |
| --- | --- | --- |
| Search and newest Packs | A person opens or searches a Pack list | Search words, at most 100 characters |
| A version's file | A person previews or takes a Pack | The Pack's id and version |
| `POST v1/updates` | At most daily, when an Owner or Admin opens the Packs page | The Installation's list of installed Marketplace Packs with their oldest versions, and Ziffr's version. Never by Workspace |
| **`POST v1/installations`** (new) | Once in 24 hours, from the hourly scheduled jobs. An Installation that runs none is not counted | `{ "installation": "<random id>", "ziffr": "<version>" }` and nothing else |

- **The Installation ID** is a random UUID made on the Installation when the connection is first on. It is derived from nothing. The Installation Settings show it. It is kept when the connection is turned off and sent nowhere then. A restored or copied database keeps it, so the count treats copies as one.
- **The ID travels only in `v1/installations`.** No search, download or updates request holds it.
- **The answer is ignored** beyond success or failure: no body is read, nothing is changed by it. A failure is not retried before the next day and shows nowhere but in the Installation Settings.
- Never sent: a Workspace's name, id or data, a person, an address or domain of the Installation, how many Workspaces or people it has.
- The demo, a demo-only Installation (ADR 0016), CI and tests send nothing.
- The Installation Settings show the state, the last message sent (its exact text) and when the Marketplace last answered.

### What the Marketplace keeps

| What | Kept | For how long |
| --- | --- | --- |
| Per Installation ID: first day seen, last day seen, latest version | In the service's database | Deleted 13 months after the last day seen |
| Counts per day and version, without ids | The result | No limit |
| Network (IP) address | Used to answer and to limit requests | Never stored beside an Installation ID, search words or a list of Packs. Access logs that hold it are deleted after 7 days; limit counters hold a keyed hash for 24 hours |

- The Marketplace does not look up where an address is, join the daily message to other requests, or build a profile.
- Rows are not published, sold or passed on. Only counts may be.
- The count is rough: anyone can invent ids. New ids from one address are limited per day.
- Every server that connects shows its address to the Marketplace, like any web request. The documentation says so plainly.
- **The privacy notice is the owner's task** (spec 0059, question 1) and must be published before a release that can send the daily message. The periods above are proposals for it.

This replaces, in spec 0059, "What the service learns from an Installation", which now also lists the Installation ID.

## Screens

**Unreachable** means the connection is on and a request fails or times out. The words: "**The Marketplace is not reachable at the moment.** Please check back later." with **Check again**. **Off** (and Not chosen yet) never says "check back later": "**The Marketplace connection is off on this Ziffr.** You can add a Pack from a file." Installation Admins also get **Marketplace settings**; others read "Whoever runs this Ziffr can turn it on."

| Screen | Unreachable | Off |
| --- | --- | --- |
| Packs page: the Marketplace list | The unreachable block in its place. Installed Packs, **Choose a Pack file…**, Set it up and Export as Pack work | The off block, the same things work |
| Packs page: a preview from the Marketplace | The same block; nothing is installed | Not reachable from the page |
| Packs page: an installed Pack's update | An update already found stays listed; opening it shows the block. Installed items are untouched | No update is asked or offered. A newer file can be chosen |
| Packs page: withdrawal lines, **Report this Pack** | Last known lines stay. The report link opens in the browser, which may fail | The same |
| First Steps: `start` | Unchanged: both choices show. Nothing is asked of the Marketplace yet | Unchanged |
| First Steps: the list of sets, one set | The block, **Check again**, and first **Add my first metric instead** (the clean slate). **Back** works | The off block, **Choose a Pack file**, and first **Add my first metric instead** |
| First Steps: resumed or typed `sets` or `set` | As above, never a blank or a loop | As above |
| Use this pack, from the Marketplace | Before the preview: the block with a way back. Once installed, the flow needs no network | The off block |
| Use this pack, installed Pack | Works | Works |
| New dashboard, "from a Pack" | Leads to the Packs page, as above | The same |
| Installation Settings, Marketplace | Last answer and last failure, in words | The switch, what is sent, the Installation ID |
| Help panel, Pack Guides of installed Packs | Works | Works |

- **First Steps never traps a person.** The clean slate is one press on every such screen, and First Steps can be finished without a Pack.
- **A file in First Steps** goes through the same checks and confirmation as on the Packs page, then into Use this pack. Owners and Admins only.
- **Phones:** the new blocks follow `docs/guides/phone-screens.md`. The Packs page stays as its Route Tier says; First Steps offers no file picker on a phone and shows the clean slate.
- Nothing is cached to stand in for the Marketplace.

## Ready-made sets without built-in Packs

- **The listing says whom a Pack is for.** It gains the Pack Audience and, for a Pack for private use, the First Steps topics it fits. The Installation ranks the list itself; the Workspace Profile and Business Functions are never sent (spec 0052).
- **First Steps offers only Ziffr's Packs**: signed by the Marketplace, handle `ziffr`. Which of them are left out (board meeting, workspace usage, operator figures) becomes a mark in the listing instead of a list in code.
- **Use this pack** gains `{ marketplace: id, version }`. It previews from the fetched file and installs at **Set it up**, as Ziffr's own Packs do today (spec 0068). The signature and every check apply.
- **Behaviour tied to Ziffr's own Packs** (made-up numbers in `practice-relations.ts`) applies only to a signed `ziffr/` Pack, never to an uploaded file under the same id. Others get the general made-up numbers.

## Upgrading existing Installations

- **Installed Packs stay**, with everything made from them. Nothing is uninstalled or changed.
- Installs recorded as `included` keep that record, and the value stays allowed in the database. The page reads "Came with an earlier version of Ziffr."
- With the connection on, they are asked about in `v1/updates` like Marketplace Packs, which lengthens the list sent. Taking an update, after the usual preview, records the install as from the Marketplace.
- With the connection off, a newer downloaded file updates them.
- A First Steps or Use this pack draft in a browser that names a built-in Pack falls back to the list.

## A server without internet access

Keep the connection off. Download a Pack's file on the Marketplace's web pages, without an account (spec 0059), and choose it on the Packs page. Today such a file reads "Uploaded file. The Marketplace did not check it." even when it is Ziffr's own (see open question 3). A company's private Packs travel the same way, and exporting sends nothing anywhere.

## The demo, Practice Workspaces and tests

- **The demo** reads, fetches and installs no Pack today. That stays, and no migration or seed needs a Pack.
- **Practice Workspaces** install from the Marketplace or a file like others. Their installs are still left out of the updates question unless the asker is in one (spec 0063). Without the Marketplace they offer a file.
- **`packs/` stays in the repository** as the source of Ziffr's Packs: the release pipeline publishes them (spec 0059, step A) and tests read them. It is no longer part of the app or the image. The generator and `included-packs.generated.ts` go.
- **Tests need no network.** They use a stand-in Marketplace that serves `packs/` signed with a test key. `ZIFFR_MARKETPLACE=off` in CI and local scripts unless a test sets the stand-in. A check fails if a test or CI run reaches the real address.
- **Development** (`pnpm prototype`) runs with the connection off; the stand-in can be started to see the screens.

## Order of work

Not for 0.21.0. Tickets in order; none is open yet.

| # | Ticket | Blocked by |
| --- | --- | --- |
| 0 | Spec 0059 step A: the service live, Ziffr's Packs published by the pipeline, both public keys shipped, web download without an account, #1192 to #1197 | the owner's one-time steps |
| 1 | The contract: audience, topics and the First Steps mark in a listing; `v1/installations`; schemas and the stand-in | 0 (#1192) |
| 2 | In the Marketplace's repository: `v1/installations`, the retention above, log deletion | 1; privacy notice |
| 3 | The connection's three states: setup step, upgrade migration and notice, `ZIFFR_MARKETPLACE_COUNT`, Installation ID, daily message, Installation Settings, self-hosting guide | 1, 2 |
| 4 | Unreachable and off states on the Packs page | 1 |
| 5 | First Steps and Use this pack from the Marketplace and from a file, ranking from listings, behind a server setting that is off | 1, 4 |
| 6 | Tests and development on the stand-in; `included` installs updated from the Marketplace | 1 |
| 7 | Hosted Ziffr turns ticket 5's setting on | 3, 5, 6 |
| 8 | **Remove the built-in Packs**: the list, the generator, `{ included }`, the setting of ticket 5; user guide, glossary, threat model | the gate below |

### The gate before built-in Packs are removed

All of these, then the owner says go:

- [ ] The Marketplace has been live at its address for 60 days.
- [ ] Measured from outside every 5 minutes, it answered at least 99.5 % of the time in the last 60 days.
- [ ] No signing incident is open.
- [ ] Every built-in Pack, private ones included, is published, and a fresh self-hosted Installation installs and updates each from the real address.
- [ ] A release that ships the Marketplace Keys and ticket 3 has been out for 30 days.
- [ ] Hosted Ziffr's First Steps has used the Marketplace for 30 days.
- [ ] A downloaded file installs on an Installation without internet access.
- [ ] Privacy notice, imprint and terms are published.
- [ ] The release before the removal says in its notes that the next one ships no Packs.
- [ ] An independent security review of tickets 3, 5 and 6 has passed.

## Changes to earlier specs

| Spec | It said | Now |
| --- | --- | --- |
| 0030, story 13, "Self-hosted Installations", decision 19 | The connection is off by default; no connection unless turned on | On by default for a new Installation, said in setup. Nothing before someone was told; an existing one is asked |
| 0030, "The five starting Packs", decision 20 | Kept in `packs/` so they work offline | Still kept there and published; not shipped. Offline means a downloaded file |
| 0030, "What Ziffr sends" and testing | Only what it asks for and Ziffr's version | Also the daily Installation ID and version |
| 0031, out of scope | No phone-home to Ziffr by default | One exception: the daily message, only while the connection is on. Usage figures are still never sent |
| 0040, "Not DRM" | No licence check, no phone home | Still no check and no control. The count switches nothing on or off |
| 0052, ticket 4 and "Ziffr's own Packs in the app" | Packs come with the image; self-hosting depends on no Marketplace | Removed. Without the Marketplace: a file, or no Pack |
| 0052, "Nothing leaves the Installation" | Nothing of the guide goes anywhere | Unchanged: no answer or profile is sent, and ranking stays on the Installation |
| 0059, contract and "What the service learns" | Three requests | A fourth; the ID added; listings gain the fields of ticket 1 |
| 0063, made-up numbers | For Ziffr's own Packs | For signed `ziffr/` Packs |
| 0067, ready-made set and decision 6 | Sets are Ziffr's built-in Packs; the private list is in code | Sets and topics come from the listing; unreachable and off screens |
| 0068, `{ included }`, decision 8 | Ziffr's own Packs install at "Set it up" | The same for `{ marketplace }` from First Steps; Marketplace previews elsewhere and files still install on the preview |

Spec 0059's "no Marketplace only rule" stays: files keep working.

## Glossary (changes with the tickets)

- **Pack:** drop "Ziffr's own Packs … come with each release".
- **Marketplace:** add that Packs come from it or from a file.
- **Installation ID** (new): a random number an Installation makes for itself and sends the Marketplace daily so Installations can be counted. It names no person or Workspace and lets nobody reach the Installation. _Avoid_: Device ID, license key, tracking ID.

## Threat model changes (with the tickets)

- **Boundary 17:** on by default after being told; the three states; the daily message, its exact body, the ignored answer; what the Marketplace keeps. The sentence "off unless an Installation Admin or the server turns it on" goes.
- **Boundary 16:** the `included` origin, signed without confirmation, goes. Ziffr's own Packs arrive over the network and are trusted only by signature and checks.
- **New risks to record:**
  - Address, version and Installation ID together show which servers run an old version. Hence no stored addresses, short logs and restricted access.
  - A server learns nothing it must obey, but whoever holds the Marketplace's domain receives the daily message. Signatures still protect files. The domain needs renewal and DNS protection.
  - A Marketplace outage or a stolen Marketplace Key now affects every new Workspace's ready-made sets.
  - The count can be inflated by anyone.
- **Tests:** off and not chosen send nothing; an upgrade sends nothing; the daily body holds two fields; no other request holds the ID; a large, slow or strange answer changes nothing; the demo sends nothing.

## Testing

- Each row of the screens table, in tests and in a browser at 390 and 320 wide, light and dark.
- The upgrade test: an Installation with `included` installs and no choice upgrades, records no request, keeps its Packs, and shows the notice.
- A new Installation records no request before the setup step is finished.
- Two scheduled runs at once send one message.

## Out of scope

- Any change to payments or paid Packs.
- A private or company Marketplace beyond today's `ZIFFR_MARKETPLACE_URL`.
- A mirror or bundle of Packs for offline Installations.
- Any other figure sent to Ziffr, and any message from the Marketplace that changes an Installation.

## Open for the owner

Each has a proposed default, used above.

1. **Before anyone was told:** nothing is sent until the setup step is finished or the environment says `on`, so an Installation set up only by its environment is not connected by itself. Default: yes. The other reading of "on by default" connects it at first start and says so only in the log and guide, and counts more.
2. **An existing Installation that had turned the connection on:** the daily message waits for an Admin to confirm, or `ZIFFR_MARKETPLACE_COUNT=on`. Default: yes.
3. **A downloaded Ziffr Pack on an offline server** reads as unchecked. Default: not a blocker; a later ticket lets the download carry its signature so an upload shows who published it (spec 0030 notes this is not built).
4. **One switch or two:** one switch for Packs and count, as decided. `ZIFFR_MARKETPLACE_COUNT` exists only for question 2; default: it never turns the count off on its own, so no second switch.
5. **Unreachable:** installed Packs and file upload stay usable. Default: yes.
6. **First Steps** always offers "Add my first metric instead". Default: yes.
7. **Switch off:** the screens say so and offer a file, not "check back later". Default: yes. Should they also link to the Marketplace's web pages for downloading? Default: yes, a link the person's browser opens.
8. **Retention:** 13 months per ID, 7 days for logs, 24 hours for limit counters. For you and the lawyer.
9. **"Run reliably":** the gate's 60 days and 99.5 %. Default: as listed.
10. **Who is counted:** hosted Ziffr sends like any Installation and is subtracted at the Marketplace. Default: yes.
11. **All built-in Packs are published**, the operator figures included. Default: yes.
12. **The private Packs of #1410** can merge as built-in ones and move with the others. Default: yes; ticket 1 gives their topics a place in the listing.
