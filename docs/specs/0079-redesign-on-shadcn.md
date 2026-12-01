# 0079 Redesign: every screen on shadcn components, one Boardroom look for app, email, brand and website

**Status:** draft, for release 0.24. **Tracking:** #1631, with one issue per ticket (#1632 to #1652).

**Changed by [spec 0080](0080-home-the-count-and-getting-started.md)** (owner, 1 December 2026), which adds Home, one count, a narrower Schedule, a new menu order and dashboard header, and later getting started and messages:

- New features and flows are in 0080, with their own tickets. A new read that depends on who is asking gets a security review there, whatever decision 5 says.
- Tickets 8 (#1639), 9 (#1640), 10 (#1641), 13 (#1644) and 15 (#1646) are re-scoped; each has a comment saying how. Tickets 11, 12 and 14 do not change.
- Nothing becomes unreachable (decision 3), but the Schedule's To do view moves to Home, and Home's next-step card replaces the demo's guided tour widget.

## Problem Statement

Ziffr has the start of a look (the Z mark and its colours) but no design system: no wordmark, no brand guide, colours kept apart in the app, the emails and the website. Its screens do not look or behave as one product. shadcn is set up, but `Select`, `Table`, `Card`, `Checkbox` and `Separator` are imported nowhere, about 150 dropdowns are plain `<select>` elements, and many buttons and fields are plain HTML. Ziffr's own colour names and textures run beside shadcn's. A mock-up of the Metric page with a clearer hierarchy was judged much better than today's screen.

## Solution

1. Every screen is redesigned on shadcn components, used consistently.
2. One set of colour and shape names, shadcn's, with the **Boardroom** values.
3. Layouts follow the mock-up: the number that matters first, related things beside it, more on the first screen.
4. The same look, from one source, for the app, emails, the Standard Themes, the website and a brand guide, with a wordmark beside the Z.

**Boardroom:** classy, clearly business-focused and modern. A dark ink sidebar frames the page; white cards with a hairline and soft depth sit on a stone canvas (warm, without a pink tinge); a clean grotesque for text and figures; a blue accent on the data line and highlights, never as a large fill. The Z mark and its colours (board `#1f1917`, paper `#f8f4f1`, coral `#ef8b7b`) are unchanged.

Mock-up (Metric page, phone and desktop; private): https://claude.ai/artifact/FQ4Q2FqKRWqJdNVq4fjVmi

## Decisions (owner, 1 December 2026)

1. shadcn components, not plain HTML or components written by hand, unless there is a truly compelling reason.
2. Boardroom colours with the mock-up's layouts.
3. Desktop layouts may be rearranged. Nothing is removed: every figure, action and tab a screen has stays reachable.
4. There are no customers yet. Themes, View Links and decks are part of the redesign and may change in look. Nothing is kept for compatibility.
5. **No security review** for work under this spec, also where a screen shows more of what the person may already see. The core's visibility rules decide what is shown. A change to who can see or do something is not part of this spec and follows the normal rule.
6. A cheaper model builds it.
7. This is **not** the phone-only version: no separate phone views and no hidden menu entries.
8. The email layout, the logo wordmark, the brand guide and the website are part of it.
9. Every comparison stays, **month-on-month (MoM)** included, also where it repeats the previous period.

## Implementation Decisions

### Components

- Components come from shadcn (style `base-nova`, on Base UI) in `components/ui`. Add what is missing, among them Native Select, which keeps a phone's own picker.
- A component of Ziffr's own is built from those parts. Compelling reasons for not using one are listed in the design guide, with the reason. Expected: charts, the deck and free-layout editors, the formula editor, file and hidden inputs.
- Decks, PowerPoint and PDF drawing are not browser screens: they take the colours, not the components.
- A shared component that nothing uses at the end is removed.
- A check in `pnpm precheck` and CI fails on a new plain `button`, `input`, `select`, `textarea` or `table` outside `components/ui`, and on a literal colour. Today's cases are on a list, one file per area so that pull requests built side by side do not collide, that only gets shorter and is empty, apart from the listed exceptions, when the spec is done.

### Tokens, one source

- A package, `packages/design-tokens`, holds colours, type, spacing, radius, shadow and motion in one JSON file in the shape of the W3C Design Tokens format, in layers: primitive (the raw ramp), semantic (shadcn's names, plus good, bad and the data colours) and component only where a component truly needs its own. Components use semantic names, never a primitive.
- A script generates, never edited by hand: `tokens.css` for the app and the website (`oklch()` with sRGB fallbacks, light and dark under today's Appearance switch); email values (plain sRGB hex and a web-safe font stack, since mail clients ignore `oklch()`, custom properties and web fonts); the two Standard Themes (Ziffr Light, Ziffr Dark); the swatches of the brand guide.
- The package's tests hold every text and ground pair to 4.5 to 1, every data colour to 3 to 1 on a card, good and bad apart in lightness as well as hue (also under a simulation of red and green colour blindness), and each fallback close to its `oklch()` value.
- Published to npm as `@ziffr/design-tokens` like the other packages for programs, with a release the owner makes. The tokens are MIT. The brand files (mark and wordmark) sit in a folder of their own with a trademark note: the licence does not cover the Ziffr name or mark.

### Colours and shape

Light values. The dark set is designed, not inverted, and approved with the reference screens.

| Name | Value |
|---|---|
| `--background` | `#f4f3ef` |
| `--card`, `--popover` | `#ffffff` |
| `--foreground`, `--primary` | `#1c1b18` |
| `--primary-foreground` | `#f4f3ef` |
| `--muted-foreground` | `#625f55` |
| `--border` | `#e3e1d9` |
| `--sidebar` / `-foreground` / `-accent` / `-border` | `#1c1b18` / `#f4f3ef` / `#2c2a25` / `#3b3930` |
| `--sidebar-primary` (accent on the dark sidebar) | `#7fa6f0` |
| `--chart-1`, `--ring` (accent) | `#2457c5` |
| `--destructive`, bad, and its ground | `#b3261e`, `#fbe7e4` |
| good, and its ground | `#23704a`, `#e3f1e9` |

- The accent is blue: `#2457c5` on light grounds (data line, selected tab, focus ring), `#7fa6f0` on the dark sidebar. It is chosen to be unlike the colours for good and bad. Coral stays in the Z mark only.
- shadcn's `--accent` is a hover ground, not the brand colour.
- 12 px radius on cards, 8 px on controls, a hairline and a soft shadow on cards. Textures and cast shadows go.
- Type stays Inter.
- Tests hold text to 4.5 to 1 and data colours to 3 to 1, light and dark.

### Theming

- A Theme writes the whole set of names, including `--primary`, `--popover` and `--ring`, which it does not set today. Popups opened from a themed area follow the Theme.
- Ziffr's own colour names (`--color-desk`, `--color-ink`, `--color-paper` and the others) and the texture settings are removed.
- The Theme format may change where that is needed. Standard Themes and demo data are updated with it. Migrations stay add-only.

### Screens

- Page templates for the common shapes: list, detail, form, settings section.
- Each screen keeps the phone rules (`docs/guides/phone-screens.md`): looked at 390 and 320 wide, light and dark. It adapts by width as today.
- Screens load data through the core functions that exist. No query outside the core.
- The user guide chapter of a changed screen is updated in the same pull request.

### Wordmark, email, brand guide, website

- **Wordmark:** drawn once as a vector (`ziffr-wordmark.svg`) beside the Z, light and dark, with a clear-space rule. The owner picks from a few options shown on real screens. `scripts/app-icons.mjs` produces every PNG.
- **Email layout:** takes its colours, font stack and wordmark from the generated email values. A Workspace's Theme still decides what it decides today.
- **Brand guide:** on the docs site, grown from `docs/brand`: mark and wordmark, clear space, colours with their contrast checks, type, chart palette, voice, and the few components that carry the look.
- **Website:** it lives in a repository of its own. Its pages and text stay; it takes the tokens, the wordmark and the Boardroom look. Until the package is published it keeps one marked copy of the values.

## Testing Decisions

The existing tests and the phone walk stay green. The token tests above run in CI; the Theme tests run unchanged on the generated Standard Themes; the email layout's tests gain one that its colours equal the generated values. Each pull request that changes a screen says what was looked at, with screenshots at 1440, 390 and 320, light and dark.

## Tickets

Plain controls today are in brackets: a rough measure of size.

| # | Ticket | Needs |
|---|---|---|
| 1 | `packages/design-tokens`: the JSON, light and dark values, the generator and its tests | |
| 2 | The app on the tokens: textures and old names gone, Themes write the full set, Standard Themes and demo data | 1 |
| 3 | Shared components: add the missing ones, restyle all, a design guide with the exceptions | 2 |
| 4 | The check for plain controls and literal colours, with today's list | 3 |
| 5 | App shell (sidebar, header, tab bar, Slide-over) and page templates | 3 |
| 6 | Reference screens: Metric page, a dashboard, a settings form; their patterns written into the design guide. **The owner approves them, dark colours included, before 7 to 15 start** | 5 |
| 7 | Shared parts in `components` (157), split into several pull requests | 6 |
| 8 | Metrics: list, new, a period (61); "From a Pack…" in New metric (0080) | 6 |
| 9 | Dashboards, Gallery, Stories, View Links, Snapshots; new header, Main dashboard (0080) | 6 |
| 10 | Schedule (Days, Asked by me, Timeline), Actions, recording and sending values (about 25) | 6, #1670 |
| 11 | Settings, in two pull requests (93) | 6 |
| 12 | Team, Audit Log, Changes, Connectors, Installation (about 50) | 6 |
| 13 | Workflows and Analyze (52); Heads-ups become a link (0080) | 6; the link after #1674 |
| 14 | Decks and Themes screens, deck colours (about 40) | 6 |
| 15 | In 0.24 only the invitation page and Packs; sign-in, welcome, first steps, set-up and try wait for 0080 | 6, #1669, #1676 |
| 16 | Empty the list, remove what is unused, finish user guide screens | 7 to 15 |
| 17 | Wordmark: options on real screens, **the owner picks**; vector files and icons | |
| 18 | Email layout on the generated values, with the wordmark | 1, 17 |
| 19 | Brand guide on the docs site | 17; finished after 6 |
| 20 | Publishing of `@ziffr/design-tokens` set up, with brand files and trademark note | 1, 17 |
| 21 | Website: tokens, wordmark and Boardroom look (pull request in its own repository) | 6, 17 |

## Out of Scope

A phone-only version; new features or flows (those of release 0.24 are in [spec 0080](0080-home-the-count-and-getting-started.md)); new website pages or text; any change to permissions or visibility.

## Open Questions

- **Wordmark:** lowercase or capitalised, a drawn Z or the typeface's own. Decided in ticket 17.
- The mock-up shows 12 months of the chart first, with all one click away. Settled on the reference screens (ticket 6).
