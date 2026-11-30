# 0073 Create a Pack and publish it from Ziffr

**Status:** in progress. Tracking issue #1422. Builds on specs 0030, 0039, 0058, 0059 and 0068. Screens read from `main` at `0f8c8eb57`.

## Problem

- **Export as Pack** forgets everything when it closes: id, version and choices. Every update starts again.
- A dashboard, deck or Workflow goes in only after **Save as template** on each. A single widget cannot go in at all.
- Export writes no Position, Repeat or Total, so a Pack such as Sales forecast can only be written by hand.
- Publishing means downloading a file, opening another site and uploading it.
- Ziffr's own Packs are published with a terminal, a key and access to the server.

## Decisions (2026-11-29, by the owner)

1. A publisher in Ziffr covers dashboards, decks, Workflows and widgets.
2. Whatever it does not cover, such as roles, is added **in the Pack's file**: the person downloads it, edits it and uploads it. Ziffr has no JSON editor.
3. Publishing is done on the web, confirmed with **2FA**.
4. Ziffr's own Packs take one more step: a **release on GitHub**.
5. Screens are judged as an end user: no file, id or version number to deal with, unless the person chooses to edit the file.
6. A publisher cannot change their handle later: it is part of every Pack id.
7. A person who lost phone and backup codes is checked by a moderator.
8. The license is two plain choices: CC BY 4.0 first, MIT second.
9. The Marketplace window confirms the email address with a mailed code, not a sign-in link.
10. While Ziffr's own Packs also ship inside the app, `packs/` in the repository is their master, until the built-in Packs go.
11. Single widgets are in the first release, built last.
12. A Pack file can also be **imported from GitHub** ([below](#import-from-github)).
13. A Pack says whether it is **made for** desktop, phone or both, as checked by its publisher (`madeFor` in the file, optional). Step 4 shows the preview at both sizes, the phone size at a phone's real width. **Publish** waits for the choice and the tick **I looked at these sizes**; a later change to the Pack's items, guide, set-up, Positions or Repeats takes the tick away. An uploaded file keeps what it says, and still needs the tick. Before installing, Ziffr shows it as the publisher's statement, never its own. **Export as Pack** and Ziffr's own Packs from the repository do not change.

## Words

- **Pack Draft** (new): a Pack a person is making, kept in the Workspace until and after it is published. It is that person's own. _Avoid_: project, template pack, package.
- **Position** and **Repeat** stay the words in the file and the glossary. Screens may say "role" and "list" where a glossary term would confuse; settle this in ticket 1.

## My Packs

**Workspace → Packs → My Packs** replaces **Export as Pack**. Owners, Admins and Members; Guests see nothing of it.

While My Packs is switched off (`ZIFFR_PACK_DRAFTS`, the default), **Export as Pack** stays as it is. It is hidden only where the switch is on, and its dialog is removed when the switch goes. Both use the same fields and the same core for the logo, where numbers come from, the guide, the set-up questions and **Try it**.

It lists the person's Pack Drafts with one state each: **Draft**, **Waiting for release** (Ziffr's own), **Taking a closer look** (held), **Live**, **Withdrawn**. Actions: **Create a Pack**, **Upload a JSON file**, and on each draft **Continue** or **Update**, **Download JSON**, **Upload changed JSON**, **Delete**.

## A Pack Draft is the file

The draft stores the Pack document itself, plus which Workspace thing each item was taken from. This is what makes download and upload lossless.

- A form changes only what it knows. Everything else in the document stays as it is, including Positions, Repeats and Totals.
- Download gives exactly the stored document. Downloading and uploading it unchanged changes nothing.
- An item taken from the Workspace is a copy. **Take it again** replaces that one item, after showing what changes. If a Position or Repeat then points at something that is gone, the check says so and nothing is saved.
- At most 1 MiB a draft, as a Pack file today. At most 20 drafts a person.

## The steps

| Step | What the person does |
| --- | --- |
| 1. What's in it | Tabs for Dashboards, Decks, Workflows, Widgets and Themes. Picks the real things, with no **Save as template** first. One item is enough. Needed Metrics come along and are named |
| 2. Tell people | Name, one sentence, logo, where each number comes from (filled in where Ziffr knows it), license, the Pack Guide |
| 3. Set-up questions | The words and numbers Export asks today. Where the file has Positions or Repeats, their questions too. Otherwise a note that roles are added in the file, with **Download JSON**, **Upload changed JSON** and the guide. A preview shows the installer's screens |
| 4. Preview | What the installer sees, for each kind picked, with sample data, and **Try it**. Problems are listed with a link to each, and **Publish** waits for them. **Desktop** and **Phone**, then **Made for** and the tick (decision 13) |
| 5. Publish | The Marketplace window |

The person types no id and no version. The id is the handle and the name's slug, fixed at the first publish. The version is 1.0.0 first; later Ziffr raises the major number when an item, Position or Repeat is gone, the minor when one is added, else the patch.

## Download and upload

- **Download JSON** is offered on step 3, after publishing and on My Packs, so a role can be added before the first publish.
- **Upload** runs the checks of an install (`checkPack`) on the server. Each problem is named with its line, and nothing changes.
- A sound file shows what it adds, changes and removes against the draft, then **Replace my draft**. A removal is never silent, so an old download cannot quietly undo newer work.
- A file with another Pack id becomes a new draft instead.
- A file uploaded from My Packs starts a new draft. This is how a hand-written Pack gets in.
- Ziffr sets `version` at publishing, whatever the file says, and writes the lowest `format` and `ziffr` the content needs.

## Import from GitHub

For a person who keeps the Pack file in a repository.

- **Import from GitHub** sits beside **Upload a JSON file**. The person pastes the address of one file, as the browser shows it on github.com.
- Public repositories only. Ziffr stores no GitHub account or token. A private file is downloaded and uploaded instead.
- From there it is an upload: the same size limit, checks, list of changes and **Replace my draft**.
- The draft keeps the address. **Check GitHub for changes** fetches it again when the person asks, never by itself, and publishes nothing.
- The address is untrusted. Only a file on github.com is accepted; Ziffr builds the raw address itself and fetches it through the core's guarded outbound request (https, public addresses, no redirect, size and time limits). The answer to a failed fetch says no more than that the file could not be read.
- An Installation that cannot reach GitHub says so.

## Widgets in a Pack

No file format holds a single widget today.

- New `ziffr.widget-template/1`: a Widget Template as a file (view, settings, words, Slots), checked like the other formats.
- New Pack format `ziffr.pack/4` with a list of widgets; older Packs read as before.
- Step 1 offers saved Widget Templates and any widget on a dashboard the person may change.
- After installing, it is listed under the Pack where a widget is added.
- The Marketplace's copy of the Pack kit is updated before such a Pack can be published.

## Publishing from Ziffr

**Publish** opens a window on the Marketplace. Ziffr holds no Marketplace password or session.

1. The person's browser hands the file to the Marketplace. The Marketplace keeps it for one hour, lists nothing, and sends nobody a message.
2. The window runs the publication checks **before** asking for a code, and shows problems.
3. **Once only:** confirm the email address with a mailed code, choose a handle, set up an authenticator app and save backup codes.
4. It shows name, version and contents as received, and asks for the 6-digit code. Every publish asks again, also an upload on the Marketplace's own page.
5. Once the checks pass, and so before the code, the window answers with a **status key** for this one submission. Ziffr keeps it with the draft and uses it to read the state and the reason of a hold, nothing else.

Before the first publish Ziffr knows no handle: the file's id is `unpublished/<slug>`. The Marketplace puts the publisher's handle in place of `unpublished`, changes nothing else, and gives that handle to nobody. The exact rules are in `docs/reference/marketplace.md`.

A lost phone: a backup code, then a new set-up. Without backup codes, a moderator checks the request.

The contract (hand-over, answers, status) goes into `@ziffr/pack` and `docs/reference/marketplace.md`. How the service does it stays in its own repository.

Publishing is offered only while the Marketplace connection is on. It works from a self-hosted Installation.

## Ziffr's own Packs

The same steps and the same code. The version then waits: **"One more step: release on GitHub"**, with a link. The owner checks name, version and fingerprint there and runs the release workflow, which signs with the release key. The signer's rule is unchanged: nothing under `ziffr/` is listed without that signature. **Later** leaves it waiting.

A hacked Marketplace server then cannot publish as Ziffr on its own. The release key moves from the owner's machine to GitHub, which needs an ADR before ticket 10.

## Security and visibility

- A draft is read and changed only through core operations with an Actor, and only by its creator. Taking an item needs the same sight of it as Export today.
- A draft holds no value and no person. It keeps its copies if the person later loses sight of the source, as a downloaded file would.
- An uploaded file is untrusted: size first, then the checks, on the server; shown as plain text.
- The hand-over is untrusted and needs no account: size and rate limits, expiry, and publishing only by a confirmed step on the Marketplace's own page. A page that hands over someone else's file still needs the person to read the contents and enter a code.
- Drafts are deleted with their owner's account and Workspace, are left out of a Workspace Export, and are classified for the demo, which publishes nothing.
- A person's drafts are deleted when their membership of that Workspace ends, by the database, as their Personal Webhooks are. A new invitation brings none back.
- A change to Guest keeps the drafts and hides them. They show again when the person is a Member, Admin or Owner again. They count towards the 20 all along.
- Creating a hand-over is recorded in the Audit log.
- A security review covers upload, the import from GitHub, drafts, the hand-over, 2FA and recovery, and the release workflow.

## Order of work

| # | Ticket | Blocked by | Done when |
| --- | --- | --- | --- |
| 1 | Pack Draft: glossary, migration, core operations, My Packs list | none | A database test shows another person and a Guest see nothing |
| 2 | Download and upload with problems by line and the list of changes | 1 | Sales forecast round-trips unchanged; a broken file changes nothing |
| 3 | Step 1 from real dashboards, decks, Workflows, Themes and Metrics | 1 | A dashboard goes in without **Save as template** |
| 4 | Steps 2 to 4 on a draft; Export as Pack removed | 2, 3 | A Pack is made, tried and downloaded without typing an id or version |
| 5 | Widget file format, `ziffr.pack/4`, installing it | none | A widget installs and can be added to a dashboard |
| 6 | Widgets tab in step 1 | 3, 5 | A Pack with one widget is made |
| 7 | Contract for hand-over and status, with a stand-in | none | Both sides pass the same checks |
| 8 | Marketplace: hand-over, publisher 2FA, backup codes, status | 7 | Publishing without a code is refused |
| 9 | Publish from Ziffr and states on My Packs | 4, 7, 8 | Live, held and refused each show |
| 10 | ADR, then the GitHub release for `ziffr/` | 8 | Nothing is listed until the workflow ran |
| 11 | Guide "Add a role", example files, user guide chapter | 2 | The example uploads without a problem |
| 12 | Import from GitHub, and **Check GitHub for changes** | 2 | A public file imports; any other address is refused |
| 13 | Security review | 8, 9, 10, 12 | Findings fixed or accepted in writing |

## Out of scope

- A builder for Positions, Repeats and Totals, and a JSON editor.
- Opening the Marketplace to other people (spec 0059, step B). Until then only the owner can publish.
- Paid Packs.
- Private GitHub repositories, other code hosts, and pushing a draft to GitHub.
