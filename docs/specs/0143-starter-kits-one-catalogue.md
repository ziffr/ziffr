# 0143: One catalogue for Starter Kits

**Status:** draft, waiting for the owner. Finishes [spec 0070](0070-packs-from-the-marketplace.md) and [ADR 0018](../adr/0018-ziffr-ships-no-packs-and-connects-to-the-marketplace-by-default.md). Where this spec and 0070 differ, this one applies.

## Problem

Starter Kits exist twice: inside each release and on marketplace.ziffr.net. The two drift apart, and the app's page looks poorer than the Marketplace's.

## Decisions

1. **The Marketplace is the one source of Starter Kits.** The app stops offering kits from its own release.
2. **The Starter Kits page keeps its job:** add to my Workspace, Installed, updates, Favourites, Made by us, Import from file, suggestions from the Workspace Profile.
3. **It takes the look of marketplace.ziffr.net**, screenshots included: the same cards, and a page of its own for each kit.
4. **Only Starter Kits move.** Feed templates (n8n), view, widget and dashboard templates, standard themes and Extensions stay in the app.

## The page

| Part | List | Kit page |
| --- | --- | --- |
| As on the Marketplace | Card with screenshot, logo, name, publisher with its mark, three lines, tags, price, rating; filter column; sort | Logo, name, rating, price; screenshots; tabs Overview, What's included, Ratings and comments, Version history; side column Includes, Works with, Details |
| Only in the app | Tabs All, Favourites, Installed, Made by us; heart; Installed and Update marks; "Suggested" with its reason; Import from file | Add to my Workspace (Set it up, Update, Uninstall once installed), heart, the preview with Sample Data, Report |

The kit page is a new route with its own Route Tier. Screen rules of `docs/guides/phone-screens.md` apply. Suggestions are still ranked on the Installation; the Workspace Profile is never sent. Ratings and comments are written only on the Marketplace, as now (spec 0141).

### Screenshots

A listing names its pictures. The Installation's server fetches them; a browser never calls the Marketplace. It accepts PNG, JPEG and WebP only (checked by content, never SVG), limits size and number, and serves them from its own address to people who may see the page. Pictures are not part of the signed file, so they are treated as untrusted. A kit without pictures shows its drawing or logo, as on the Marketplace.

## What must be solved before the built-in kits go

| Gap | Solution |
| --- | --- |
| **No Marketplace Keys in releases** (`MARKETPLACE_PUBLIC_KEYS` was empty; filled 2026-12-29) | A release ships the public signing and reserve keys. **Needed from the owner:** a real reserve key, kept offline, and both public halves |
| **Published kits are older than `packs/`** | Publish every kit, private ones included, with the `@ziffr` account, and publish again whenever `packs/` changes (a check in CI says when they differ) |
| **Demo reset** and **Showcase builds** install kits with no person and maybe no network | They keep reading `packs/` from the image. It is build material: never listed, searched or offered on any screen |
| **"Set up Ziffr operations"** and **"Set up Workspace usage"** | Their two kits ship with the button, because they match the figures that release counts (open question 1) |
| **Self-hosted without internet** | Download the file on marketplace.ziffr.net, then Import from file. The download carries its signature, so the app says who published it instead of "The Marketplace did not check it" |
| **Self-hosted with the connection off by default** | On by default, said at setup, one switch turns it off; with the daily Installation ID message (0070, decisions 3 and 4) |
| First Steps, Use this Starter Kit, New dashboard "from a Starter Kit" | Read listings and files from the Marketplace, with the unreachable and off screens of 0070 |
| Kits installed from a release | Stay installed. Updates are then offered from the Marketplace |

## Steps

Times are agent working time, estimated, reviews included. One ticket per row.

| # | Step | Repository | Time |
| --- | --- | --- | --- |
| 1 | Keys in the release; publish all kits; drift check | both, owner signs | 1 h |
| 2 | Listing gains pictures, whom it is for, First Steps topics and mark; signed download | `@ziffr/pack`, Marketplace | 2 h |
| 3 | Server fetch of pictures; cards and filters with the new look | app | 1.5 h |
| 4 | Kit page | app | 1.5 h |
| 5 | Connection on by default, setup step, daily message, unreachable and off screens | app, Marketplace | 2.5 h |
| 6 | First Steps, Use this Starter Kit and New dashboard from the Marketplace; tests on a stand-in Marketplace | app | 2 h |
| 7 | Import of a signed download | app | 1 h |
| 8 | Remove the built-in catalogue; ADR 0018 accepted; user guide, self-hosting guide, glossary, threat model, release note | app | 1.5 h |

About 13 hours of agent time, about two calendar days with two or three builders, plus the wait for one release if question 3 is answered as recommended. Steps 2, 3, 5 and 7 need a security review.

**Done when:** no screen offers a kit from the release; a fresh self-hosted Installation adds and updates every kit from the real Marketplace; a downloaded file installs without internet as "From Ziffr"; demo reset, a Showcase build and both buttons work; the page was looked at at 390 and 320 wide.

**Owner only:** the keys, signing and publishing the kits, deploying the Marketplace, and the privacy notice for the daily message.

## With the last step

- Glossary: **Starter Kit** drops "Ziffr's own … come with each release"; **Marketplace** says kits come from it or from a file; **Installation ID** is added.
- Threat model: boundary 17 (on by default, pictures, daily message); boundary 16 (no trusted `included` origin for new installs, except demo, Showcase and the two buttons).

## Open for the owner

1. **The two one-button kits.** Recommended: keep them in the release as part of the button, listed nowhere in the app; the Marketplace lists them from the same file. The other way, fetching them, makes the buttons fail without internet and lets the kit and the counted figures differ.
2. **Offline servers.** Recommended: signed download and Import from file, no bundle of kits in the image. A bundle would be the second source again.
3. **When the built-in catalogue goes.** Recommended: one release ships the keys, the connection and the new page (steps 1 to 7); the next removes it (step 8), after a fresh self-hosted Installation has passed against the real Marketplace.
