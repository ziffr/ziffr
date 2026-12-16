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
- **In a Pack or Starter Kit**: an optional field next to the Theme, validated by `@ziffr/pack` like the Theme (shape, size, allowed names). Importing it sets the Workspace's App Look; it is shown before it is applied and can be undone.
- **A person's Appearance stays theirs.** It still chooses light, dark or high contrast; the App Look supplies the colours of whichever is chosen.
- A file form (`.css` with only an `@theme` block, or JSON) can be downloaded and uploaded, read back through the same validation.

## Safe by construction

Only validated variables reach the browser, as inline custom properties on the body, as now. Nothing is built from strings into selectors or filters. Fonts come only from the fixed Font Set list. The logo stays an address from the existing logo path.

## Order of work

1. Glossary: **App Look** (new term; "Theme" keeps meaning content), and a sentence on Workspace brand folding into it. Core: the allowed-variable list, validation, contrast checks, dark values; `frameBrandOf` generalised. DB test and unit tests. (Careful work: validation of outside input. Sonnet, then a security review.)
2. Replace the 21 fixed hex colours with variables, and the side bar's fixed "Ziffr" subtitle with the Workspace's own words. (Mechanical: suited to Haiku, one pass, then typecheck and lint.)
3. The settings screen with a live preview, reset to Ziffr's look, and the download/upload.
4. The Pack/Starter Kit field and its import step.

Slice 2 is the Haiku job: a list of known files and known replacements. Slices 1, 3 and 4 touch validation or what people can see and change, so they go to Sonnet with a security review of slice 1 and 4.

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
