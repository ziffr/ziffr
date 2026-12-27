# 0121: App Theme: dress Ziffr's own screens, in Tailwind's terms

**Status:** draft, 2026-12-16. Nothing is built; no tickets yet. Questions for the owner are at the end.

## Why

The owner wants Ziffr to be customisable in two ways, and both can travel in a Starter Kit or Pack:

1. **Content**: what Ziffr draws for others (dashboards, decks, Snapshots, emails, View Links). This is the **Theme** (`GLOSSARY.md`) and already exists, with a dark variant, Font Sets and contrast checks.
2. **The app itself**: the colours, fonts, corners and shadows of Ziffr's own screens. Today only a thin part exists: the Workspace brand.

This spec is about the second. App theming is **free**: no paid gate (AGENTS.md rule 9 does not apply).

## What exists

- `packages/design-tokens/tokens.json` is the one file of default values (about 38 colours, fonts, `--radius*`, `--shadow-card`, `--card-edge`); it generates `tokens.css`. `apps/web/src/app/globals.css` maps them for Tailwind with `@theme inline` (`--color-primary: var(--primary)` and so on).
- Appearance (System, Light, Dark, High contrast) is a personal choice, set by `data-appearance` on `<html>`.
- `packages/core/src/workspace-brand.ts` (`frameBrandOf`) already puts a Workspace's accent (`--primary`, `--sidebar-primary`, `--ring`), its two fonts and its logo on the page body as inline custom properties. It is read from the Workspace's default Theme, every colour is held to 4.5 : 1 contrast, it uses `light-dark()` so the Theme's **dark variant** is honoured, and it is skipped in High contrast. Only those values go to the browser, never the Theme row (AGENTS.md rule 3).
- About 21 fixed hex colours remain in app code (`app/settings/appearance/form.tsx` 13, `components/wordmark.tsx` 5, `lib/app-colours.ts` 2). The app uses no fixed Tailwind palette classes.

So the work is to widen an existing path, not to build a new one.

## Decision: Tailwind's variables are the format

An **App Look** is a set of Tailwind theme variables (`--color-*`, `--font-*`, `--radius-*`, `--shadow-*`), the names Tailwind itself documents and shadcn/ui uses (`--color-primary`, `--color-background`, `--color-card`, `--color-sidebar-*`, `--color-chart-1` to `-5`, plus Ziffr's `--color-good`, `--color-bad`, `--color-target-band`). Reasons: Tailwind is the standard people know, an App Look can be written, read and shared by anyone who knows it, and the app's components already read these names. Ziffr's own token file stays the source of the defaults and nothing is renamed.

- An App Look is **data, not CSS**: a fixed list of allowed variable names, each with a value checked on the server (a colour in a known notation, a length in a range, a font from the fixed list). Never a stylesheet, never a URL, never free text put into a style (AGENTS.md rule 4).
- It sets the light values, and the dark values next to them (`light-dark()`, as the brand already does). A missing dark value is worked out from the light one with the same method as a Theme's dark variant, and checked for contrast.
- Contrast is checked on save, not trusted: text on surface, accent fill, focus ring and good/bad on their ground at 4.5 : 1 (3 : 1 for large text and outlines). A value that fails is refused with the reason (decided below).
- High contrast ignores an App Look entirely (it is for readability first).

## Where it lives and who sets it

- **A Workspace's App Look**: extends what the Workspace brand reads today. Owners and Admins set it on the Themes screen under a heading "Ziffr's own screens" (words checked against the glossary). Everyone in the Workspace sees it.
- **In a Pack or Starter Kit**: a list of looks next to the Themes (format `ziffr.pack/6`), validated by `@ziffr/pack` for shape and size and by the core for names and contrast. Installing adds them to the saved looks and applies none; they are shown before installing, and uninstalling removes them except an applied or changed one.
- **A person's Appearance stays theirs.** It still chooses light, dark or high contrast; the App Look supplies the colours of whichever is chosen.
- A file form (`.css` with only an `@theme` block, or JSON) can be downloaded and uploaded, read back through the same validation.

### Saved looks (decided with ticket #3704)

A Workspace holding one App Look meant that loading another one replaced it. It now keeps a list.

- At most 20 **saved looks** per Workspace, each with a name. **Load a look file** adds to the list and replaces nothing. A look can be applied, edited, renamed, downloaded and deleted.
- One look is **applied**, or none (Ziffr's own). Loading or editing a look that is not applied changes nothing for anyone until **Apply**. Saving the applied one changes what people see.
- Owners and Admins manage the list; Access Keys cannot.
- The look a Workspace had becomes the first saved look and stays applied.
- The applied look cannot be deleted: apply another or go back to Ziffr's first.
- On the User tab each person chooses, per Workspace, the applied look, Ziffr's or any saved look. A choice whose look is deleted falls back to the applied one.
- Every look is validated on write and on read.
- A Workspace Export carries the saved looks and which one is applied (format version 7); people's choices stay behind.
- A Starter Kit that carries several looks adds them to this list and applies none (ticket #3230).

The screens read a copy of the applied look kept on the Workspace, so no page needs a further query.

## Safe by construction

Only validated variables reach the browser, as inline custom properties on the body, as now. Nothing is built from strings into selectors or filters. Fonts come only from the fixed Font Set list. The logo stays an address from the existing logo path.

## Order of work

1. Glossary: **App Look** (new term; "Theme" keeps meaning content), and a sentence on Workspace brand folding into it. Core: the allowed-variable list, validation, contrast checks, dark values; `frameBrandOf` generalised. DB test and unit tests. (Careful work: validation of outside input. Sonnet, then a security review.)
2. Replace the 21 fixed hex colours with variables, and the side bar's fixed "Ziffr" subtitle with the Workspace's own words. (Mechanical: suited to Haiku, one pass, then typecheck and lint.)
3. The settings screen with a live preview, reset to Ziffr's look, and the download/upload.
4. The Pack/Starter Kit list of looks: install, update, uninstall and export (done, ticket #3230).

Slice 2 is the Haiku job: a list of known files and known replacements. Slices 1, 3 and 4 touch validation or what people can see and change, so they go to Sonnet with a security review of slice 1 and 4.

## Every screen, panel and element wears it

An App Look is worth little if some corners ignore it. Three measures, all part of the work:

1. **One audit, then a fix.** A first count in `apps/web/src` (tests, decks and canvas left out) found no fixed Tailwind palette classes, but about 13 `bg-white`, `text-black` or `border-white` uses, about 7 `rgb()`, `hsl()` or `oklch()` values in code, 1 arbitrary colour class, and the hex colours in the Appearance form, wordmark and app colours. Slice 2 clears these (colour words become variables such as `bg-card`, `text-foreground`, `text-primary-foreground`). Charts take their colours from variables, never their own, and **from the context they are drawn in**: the same chart inside a dashboard, deck, Snapshot, email or View Link takes the **Theme's** data colours (content, as today), and on Ziffr's own screens (a Metric's page, the Analysis canvas) the **App Look's** `--chart-1` to `-5`, good, bad and target band. The audit lists which charts still take the wrong one.
2. **A guard so it stays true.** `pnpm precheck` gains a check that fails on a fixed colour (hex, `rgb()`, `hsl()`, `oklch()`, a palette class, `bg-white` or `text-black`, an inline style colour) in `apps/web/src` and `packages/` components, with a short allow-list for what must stay fixed (the wordmark artwork, the brand swatches in the Appearance form that show what each Appearance looks like, deck and canvas files that have a Theme of their own, tests) and a comment on each entry saying why.
3. **A proof on the screen.** A test applies a loud App Look (every variable a distinct, clearly wrong colour) and a browser check walks the main screens, the Sheets, dialogs, menus, toasts, tooltips and the phone menu in light and dark, and reports any element still wearing the old colours. Done once per slice that adds screens, by one agent at a time.

Rule for the future: a new component takes its colours, fonts, corners and shadows from the variables. A new variable is added to the token file and the allowed list together, not invented in a component. This goes into `CONTRIBUTING.md` with slice 2.

## One look and feel: a conformance scan

Colours are one part. The owner's bar is a calm, professional, consistent app: every page built the same way, controlled by design principles, the App Look and the Theme. Today's shared parts: `page-templates.tsx` (`PageCard`, `DetailPage`), the Route Tiers table (`lib/route-tiers.ts`), the phone viewport check, and the rules in `docs/guides/phone-screens.md` and `components.md`. What is missing is a statement of the few layouts a page may have, and a scan that holds every page to it.

- **The default App Look is today's look.** It is Ziffr Light and Ziffr Dark as generated from `tokens.json`; nothing changes visually until someone picks another look.
- **Page layouts, a short fixed list:** reading column (one column, width set by one variable, today 48rem), wide (tables, canvases, dashboards), full (presentations), and the phone shell. Each route in the Route Tiers table also names its layout; a test fails until a new page does. Alignment is part of the layout (left-aligned column, not centred, unless the layout says so).
- **One way to open more:** a side Sheet for editing one thing in context, a dialog only for a short question or a confirmation, a bottom sheet on a phone. One size and one header/footer pattern for each, from shared components; a screen may not build its own.
- **A static scan** (in `pnpm precheck`): pages use the page templates, overlays use the shared Sheet and Dialog components, no page sets its own max width, padding or alignment outside the layout variables.
- **A browser scan** (viewport check extended, run in CI as the phone check is): for every route in the table at 390 and 1280 wide, light and dark, it measures the content column width and alignment, the width and edge of Sheets and dialogs, header and button placement, and sideways scroll, and compares them to the layout the route declares. Differences are listed per route.
- **First run is an audit:** it lists every page that differs today (for example the Metric page's 48rem column against a wide one elsewhere), and the owner decides which layout each belongs to before pages are changed.

## The three levers, written down

The owner's goal: when he says "this does not look good", the answer is always one of three known levers, never a one-off fix in a page.

1. **Primitives** (the design system: the 35 components in `components/ui`, the page templates, the shared Sheet and dialog): size, spacing, variants, states. Changing one changes every screen that uses it.
2. **App Look** (Tailwind variables): colour, fonts, corners, shadows of Ziffr's own screens.
3. **Theme** (content): colour, fonts, cards, slides of what Ziffr draws for others.

To make this usable, not only true:
- **A design-system reference page**, generated from the code, in `docs/guides/design-system.md` (generated reference is never edited by hand): every primitive with its variants and sizes, every page layout, every App Look variable with what it controls and where it shows, and a short "to change X, pull lever Y" table.
- **A living gallery screen** (Owners and Admins, and in development) that draws every primitive, layout, Sheet, dialog and chart in the current App Look, light and dark, with the loud-look switch of the proof step. It is what the owner looks at to judge a look, and what a builder checks a change against.
- **A rule for builders** in AGENTS.md: to change how something looks, change a primitive variant, a layout or a variable, in that order; never add a one-off style to a page. The conformance scan holds it.

## Not in this spec

Changing layout, adding new components or custom CSS. Per-person looks. Looks per dashboard (that is the Theme). Changing the Ziffr wordmark artwork: whether the Workspace logo may replace it in the side bar is a question below.

## Owner decisions, 2026-12-16

- **Logo:** no. The Ziffr wordmark stays in the side bar; the Workspace logo sits beside it as today, never in its place.
- **One switch:** no. A Theme and an App Look are chosen separately.
- **Where it is chosen:** the person chooses on today's Appearance page (Your settings), which gains the App Looks on offer (Ziffr's own, the Workspace's, those from imported Packs) next to System, Light, Dark and High contrast. Owners and Admins can set one as the Workspace's default for people who have not chosen.
- **Theme editor:** has two flavours, **Theme** (content) and **App Look** (Ziffr's own screens), as two tabs or two entries of one editor, each with its own preview.
- **Name:** "App Look" stays.

## Contrast, in plain words

Text is only readable if it differs enough in lightness from what it sits on: pale grey on white is hard to read, dark grey on white is fine. The measure is a ratio, 4.5 : 1 for normal text. A look that says "button text is light yellow on a white button" would be unreadable for many people. "Failing contrast" is such a pair of colours. Open question 1 is only what Ziffr does then:

- **Refuse:** the editor says "this text colour is too pale on this background (2.1 : 1, needs 4.5 : 1)" and will not save until it is changed. The look is always what the author chose, and always readable.
- **Adjust:** it saves, and Ziffr darkens or lightens the colour a little when drawing so it stays readable (as the Workspace brand does today). Easier, but the screen no longer shows exactly the colour chosen.

Recommendation: refuse in the editor with the reason, and adjust only for a look that arrives in a Pack (the importer cannot be asked).

- **Failing contrast: refuse** (owner, 2026-12-16). The editor refuses it with the reason. A look that arrives in a Pack is refused the same way: the import skips the App Look, says why, and imports the rest of the Pack. Ziffr never draws a colour other than the one chosen.

## Questions left

None.

## Later change: one list on each tab

The separate "Colours, only for you" cards are gone. Each look appears once in the list, with each person's own pick (a radio in front of it) beside it. The list is a side panel that the button "All looks" in the editor's top bar opens; the editor comes first on both tabs, and a row's actions are in its menu. The screens say "team default" where this spec says "applied look". "Reset to Ziffr's" in the editor only fills the draft; going back for everyone is "Make team default" on Ziffr's row. A new or loaded look is saved at once.
