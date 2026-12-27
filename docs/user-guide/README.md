# The user guide

The chapters in this folder are Ziffr's user guide, written for the people who use Ziffr, not for programmers. The app shows them at `/guide`, and every page links to it from **Help** in the sidebar, which opens it in a panel beside the page. The guide can be read without signing in.

## Editing the guide

Editing the guide needs no change to the app. Each chapter is a plain Markdown file, and the app reads the files each time someone opens the guide.

- **One file per chapter**, named with a number and an address: `04-concepts.md` is chapter 4 and opens at `/guide/concepts`. The numbers set the order. The address is the name without the number, so a chapter can move without breaking links.
- **The first `# Heading` is the chapter's title** in the guide's list of chapters.
- **To add a chapter**, add a file with a new number. **To remove one**, delete its file. Files without a number, such as this one, are not shown.
- **Link to another chapter by its file name**, `[Connecting](06-connecting.md)` or `[Feeds](06-connecting.md#feeds-numbers-from-other-systems)`. The link works both here and in the app.
- **Plain Markdown only**: headings, paragraphs, lists, tables, bold and italic, links, quotes and code blocks. HTML is shown as text, comments are not shown, and pictures are not shown yet.
- **Use the words of [GLOSSARY.md](../../GLOSSARY.md)**, with their capital letters, and never its _Avoid_ words. Write for someone who has never used a business intelligence tool.

## How the guide is grouped

The chapters are in four parts, one per thing a reader wants to do (spec 0137), followed by the glossary chapter:

| Part | Chapters |
| --- | --- |
| Start here | 01 to 08: what Ziffr is, getting started, [How do I …](03-how-do-i.md) and the ideas behind it |
| Numbers | 09 to 16: giving and managing numbers, Workflows, Actions, Hierarchies, Offered Metrics |
| Present and understand | 17 to 22: Dashboards, Findings, Analyses, Decks, Release Lists, questions |
| Run your Workspace | 23 to 34: Starter Kits, settings, members, Connections, moving, how numbers are kept, Promotions, kit offers, buying a partner's solution |

A new task also gets a row in `03-how-do-i.md`. The docs site puts these chapters into its **Start here** and **User guide** sets (`apps/docs/scripts/sync.mjs`); guides for other readers are in [`docs/guides`](../guides/).

## Parts, and the screens a chapter describes

A chapter may start with two lines that readers never see:

```md
<!-- part: Numbers -->
<!-- screens: apps/web/src/app/metrics/**, apps/web/src/components/target-chip.tsx -->
```

- **`part`** groups the list of chapters in the app: a chapter whose part differs from the one before it shows the part's name above it.
- **`screens`** names the app's files that make up the screens the chapter describes. `*` stands for any name within one folder, `**` for anything in a folder and below it.

The `screens` line keeps the guide up to date, with two checks:

1. **Every page is described.** `pnpm test` fails when a page of the app is named by no chapter (pages that are no screen of their own are listed, with the reason, in `scripts/guide-not-screens.json`), or when a chapter names a path that no longer exists.
2. **A changed screen changes its chapter.** In CI, and in `pnpm ci:local`, a pull request that changes a file a chapter names must change that chapter too. When a change alters nothing people see, such as a refactoring, put the line `No guide change: <why>` in the pull request description or a commit message instead.

Two more things keep a chapter honest:

- **`covers`** is a third hidden line, in every chapter, concept chapters too: `<!-- covers: packages/core/src/periods.ts, packages/core/src/pack*.ts; terms: Metric, Period -->`. The paths are the code the chapter describes, the terms are GLOSSARY terms it explains. `pnpm test` fails when a path matches no file or a term is not in `GLOSSARY.md`; the docs audit (`node scripts/docs-audit.mjs`) lists chapters whose covered code or terms changed since the chapter last changed.
- **Labels exist.** Every bold name and every quoted button, tab or menu name in a chapter that has a `screens` line must appear in a string of the app (`scripts/guide-labels.mjs`, part of `pnpm precheck`). A name that is built from parts, or belongs to another product, goes with a reason in `scripts/guide-labels-allow.json`. Bold at the start of a paragraph, list item or table cell is read as the guide's own lead-in and not checked.

The line `No guide change: <why nothing people see changed>` (two words or more, any case, anywhere on a line) in the pull request description or a commit message waives the chapter; the label `no-guide-change` is optional. `pnpm precheck` reads the commit messages and names the line to add. The docs audit lists the pull requests that used it.

When you add a screen, name its files in the chapter that describes it, or start a new chapter for it.

## The glossary chapter

`90-words-in-ziffr.md` holds a title, a short introduction and the line `<!-- glossary -->`. When the page is opened, the app puts the whole of [GLOSSARY.md](../../GLOSSARY.md) in place of that line, so the guide always explains the words exactly as the glossary defines them. To change a definition, change `GLOSSARY.md`. Its _Avoid_ words are shown as "Elsewhere you may see", leaving out any that are Ziffr terms themselves.

- **Bold terms become links.** In every other chapter, the first bold mention of a glossary term, such as `**Stand-in**` or `**Stand-ins**`, leads to its entry. Write the term in bold where you introduce it, and the link follows.
- **The chapter can move or go.** Renumber the file to move it; delete it and the guide has no glossary and no term links.

On a Ziffr you run yourself, a change shows as soon as the file on the server changes. A change merged into the repository reaches a hosted installation with its next deploy, without a new release of the app.

## Keeping the guide somewhere else

A team that keeps its guide in its own wiki or website sets `ZIFFR_USER_GUIDE_URL` to that page's address; the app's **Help** link then leads there. `ZIFFR_USER_GUIDE_DIR` points the app at a different folder of chapters, for example a translated copy.
