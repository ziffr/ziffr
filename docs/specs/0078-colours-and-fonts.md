# 0078 Colours and fonts, picked separately

**Status:** done (2026-12-01); decisions taken by the owner 2026-11-30. Tracking issue #1564. For release 0.23. Builds on specs 0069 (made decks) and 0074 (Theme /3, new fonts), and on #1561 (Standard Themes in the picker, the Survey Standard Theme). Since #1561 General Sans is no longer offered in Themes: a Theme that names it is read as Inter.

## Problem

A Theme holds colours **and** three fonts (`fontHeading`, `fontBody`, `fontFigures` in `ThemeTokens`). To show the same colours in other fonts, an Owner or Admin has to make and look after a second Theme.

## Decided (by the owner, 2026-11-30)

- Colours and fonts are picked separately.
- This applies everywhere, dashboards too, and ships in release 0.23.
- Option A of all six decisions below. The Fonts pick works with every Deck Design, **band** and **column** included.
- General Sans gets width tables of its own, in a ticket done with the first deck design pieces (#1561). Overtaken by #1561 itself: General Sans is read as Inter, which is measured, so no such ticket is needed.

## The decisions

Each was decided as recommended (A).

### 1. What is the font choice called?

The glossary has no word for it. Theme already rules out "style", "skin", "brand kit" and "palette".

- **A. Font Set** (recommended): one named choice of fonts for headlines, text and figures. The field is labelled **Fonts**. _Avoid_: font pairing, typography, typeface, font theme. The code type `FontSet` (`"theme" | "office"` in `deck-drawing/fonts.ts`) is renamed.
- B. Font Pairing: familiar, but there are three roles, not two.
- C. Typography: sounds like sizes and spacing can be changed too.

### 2. Where is it picked, and do View Links and Snapshots keep it?

- **A. Dashboard, deck and team default** (recommended). A Fonts field beside the Theme picker, for whoever may change the Theme there. Owners and Admins set the team default on the Themes page. The fonts drawn are the first of: the dashboard's or deck's own pick, the team default Font Set, the Theme's own fonts.
- B. Dashboard and deck only: less to build, but a team has to pick on every one.
- C. Team default only: one look for all, no exceptions.

With A, the team default also dresses emails, the form link and View Link pages, as the default Theme does today. A View Link shows the current pick. A Snapshot keeps the dashboard's own pick as it keeps the Theme today: it stores the name, so a later change of the team default still shows. The alternative, freezing the exact fonts, would treat fonts differently from colours.

### 3. Do existing Themes keep their own fonts as the default?

- **A. Yes** (recommended). With no Font Set picked, the Theme's fonts apply. Nothing looks different after the upgrade. The picker's first entry reads "From the Theme (Playfair Display and Source Serif)".
- B. No, fonts leave the Theme: existing data would have to be converted and Theme files would change.

### 4. A fixed list, or Font Sets a Workspace makes?

- **A. A fixed list Ziffr ships** (recommended), checked once for layout. A Theme can still name any shipped font for each role, as today.
- B. Workspaces make their own from shipped fonts: another screen, and combinations nobody has checked.
- C. Uploaded fonts: licences, width tables and untrusted files. Not for 0.23.

Proposed list (names to be confirmed):

| Key | Headlines | Text | Figures | Width tables |
|---|---|---|---|---|
| `plex` | IBM Plex Sans | IBM Plex Sans | IBM Plex Sans | yes |
| `franklin` | Libre Franklin | Libre Franklin | Libre Franklin | yes |
| `inter` | Inter | Inter | Geist Mono | yes |
| `editorial` | Playfair Display | Source Serif | Source Serif | yes |
| `office` | Arial | Arial | Arial | yes |
| `classic` | Georgia | Arial | Arial | yes |
| `survey` | Geologica Sharp | Geologica | Geologica Sharp | #1537 |
| `front-page` | Bricolage Condensed | Newsreader | Bricolage Grotesque | #1537 |

### 5. Do Theme files and Packs change?

- **A. No format change** (recommended). A Theme file keeps `fonts` as the Theme's default. Packs carry Themes as today. A dashboard or deck exported into a Pack leaves its Font Set out, and the export says so. The split itself then asks nothing new of the private Marketplace kit.
- B. Dashboard and Deck Templates may name a Font Set: a new Pack format version with a `ziffr` minimum of ">=0.23", and the Marketplace kit must read it first.
- C. A `ziffr.theme/4` without fonts: as B, plus a rule for what an older file's fonts mean.

`ziffr.theme/3` already requires 0.23 and is unchanged here. Whether the Marketplace kit reads /3 is part of releasing 0.23, whatever is decided.

### 6. Made decks need font widths

A made deck breaks lines from a table of character widths. Geologica, Bricolage and Newsreader have none (#1537), so Survey is drawn in Inter. General Sans, once the font of Ziffr Light, Ziffr Dark and the starting Theme Coral, is no longer pickable in Themes and is read as Inter since #1561, so it needs no table.

- **A. Do #1537 first** (recommended), then offer all eight sets. If it slips, ship the six measured ones.
- B. Offer only the six measured sets in 0.23.
- C. Offer all eight with stand-ins: a person picks a font and sees another on slides.

General Sans is in no Font Set. A made deck's PowerPoint or Keynote file keeps using Arial and Georgia, so there a Font Set changes only serif or sans. The picker's help text says so.

## Data and format

- `packages/core/src/font-sets.ts` (pure): `FONT_SETS` as `{ key, name, heading, body, figures }`, with font ids from `FONT_IDS`. It lists the six measured sets; `survey` and `front-page` are not listed, so no screen offers them and the core refuses them, until ticket 1 adds their width tables and their two rows.
- One function applies the choice: Theme tokens, own pick and team pick in; tokens with the three fonts replaced out. Screens, `fontHrefs`, `deckFonts`, emails and `theme-look` keep reading `ThemeTokens`, so they need the replaced tokens and no second input.
- New nullable columns `font_set text` on `dashboards`, `decks` and `workspaces`. Empty means "go on to the next in the order".
- The core accepts only a listed key, with the same permission and demo checks as `setDashboardTheme` and `setDeckTheme`; the team default needs the right to manage Themes. A stored key Ziffr no longer knows is ignored. A key is never written into a style.
- A Snapshot's frozen record gains an optional `fontSet`. Versions and restore include `font_set`.
- What is sent to a browser or a View Link names only the fonts it is drawn in.

## Migration and compatibility

- One new add-only migration: the three columns, and their classification for the demo. No existing row changes.
- Old Snapshots and Versions have no value, which means none picked. Restoring an old Version clears the pick.
- Theme files /1 to /3 and existing Packs load as before.
- Workspace Export carries the picks. The ticket checks how an older Ziffr reads the new field; if it refuses it, the field is written only when set.
- Glossary: add **Font Set**; Theme says its fonts are its default; Deck Design says the Theme and Font Set say colour and font; Snapshot and View Link mention it where needed.
- Spec 0074: a Dashboard Design draws in the resolved fonts. An Appearance Design styles Ziffr's own screens and is not affected.

## Tickets

Each is one pull request, under 80 agent turns, with its own tests, user guide text and release note where people notice it.

| # | Ticket | Needs | Done when | Agent time |
|---|---|---|---|---|
| 1 | Width tables for the five shipped fonts of #1537 (split the file reader off if it grows), then the Font Sets `survey` and `front-page` | decision 6 | Survey slides are measured in Geologica | 2 to 3 h |
| 2 | Core: list, resolving function, migration, setters, glossary (#1565) | decisions 1 to 4 | database tests cover order, permissions, unknown keys, demo | 1.5 h |
| 3 | Dashboards: picker, drawing (Grid and Read), Versions and restore, copies | 2 | a pick redraws at once, at 390 and 320 wide, light and dark | 1.5 h |
| 4 | Decks: picker, editor, made and hand-made decks, print and downloads | 2 | every set passes the layout check; sample files made | 2 h |
| 5 | View Links and Snapshots | 3 | both show the right fonts and send nothing more | 1 h |
| 6 | Team default: Themes page, emails, form link, chat and other outside looks | 2 | an empty default changes nothing | 1.5 h |
| 7 | Workspace Export and import, saved Templates, Pack export notice | 2 | a round trip keeps picks; a Pack says what it left out | 1.5 h |

Tickets 2 and 5 change who may change or see something: one security review each.

**Estimate:** 7 tickets, about 11 to 13 hours of agent time, about 2 days of calendar time with serial merging. Tickets 1 and 4 touch the deck drawing code and run one at a time with the deck design work. This is a judgement, not measured throughput.

## Not in this spec

Own or uploaded fonts, font sizes and weights, a pick per slide or per widget, a viewer's own font choice, and new colour formats.
