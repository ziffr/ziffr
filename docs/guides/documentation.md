# How Ziffr is documented

One standard for everyone who contributes, people and coding agents alike. Most of it is checked by machines, so it holds without anyone having to remember it.

## Where each kind of knowledge lives

| Kind | Place | Rule |
| --- | --- | --- |
| What words mean | `GLOSSARY.md` | Definitions only, no implementation. New or changed concepts update it in the same pull request. |
| Why we decided something hard to reverse | `docs/adr/NNNN-slug.md` | Only when the decision is hard to reverse, surprising without context and a real trade-off. A paragraph is enough. |
| How to do something | `docs/guides/` | Self-hosting, connecting a system, using the API, using the MCP server, [which component to use](components.md), this page. One guide per reader who is not using the app day to day: [Integration](integration-guide.md), [Admin](admin-guide.md), [Marketplace](marketplace-guide.md). A guide shows the way and links to the page with the details. |
| Where a page shows on the docs site | `apps/docs/scripts/sync.mjs` | One sidebar set per reader (spec 0137): Start here, User guide, Integration guide, Admin guide, Marketplace guide, Self-hosting, Reference, Brand, Contributing. Every page is in exactly one set. A page that changes its address gets a redirect. |
| What exactly exists | `docs/reference/` | The REST API page, the JSON schemas and the marked blocks in the guides (such as the MCP tools and the Installation Settings) are generated, never written by hand, from the code; tests fail when they are out of date (`scripts/generate-reference-docs.mjs`). |
| How to use Ziffr, for the people who use it | `docs/user-guide/` | Plain words, no code. Shown in the app at `/guide`. Each screen chapter names the files of its screens; a pull request that changes a screen changes its chapter (README in that folder). |
| What changed for users | `.changeset/`, then the GitHub release | A release note with every user-visible change (tests, docs and comment-only changes need none), written in the same pull request (`.changeset/README.md`). The Release button turns the notes added since the last release into the text of the GitHub release (ADR 0014). `CHANGELOG.md` keeps the versions up to 0.11.0; never edit its sections. |
| Why this code is the way it is | Comments in the code | See below. |

Generated reference cannot drift from the code: the definitions that validate input at runtime are the same ones it is built from.

## Comments in code

1. **Every module starts with a header comment** of one to three lines: what the module is for, and the glossary term it implements, e.g. `// Deliveries (GLOSSARY: Delivery, Delivery Preference): …`.
2. **Every exported function, type and component has a one-line doc comment** (`/** … */`) saying what it does or means, in domain words. Add a second line only for something a caller must know (a permission it checks, a side effect, a unit).
3. **Comments explain why, not what.** Rules from the domain, security reasons, trade-offs, things that look wrong but are right: write them down. Do not narrate what the next line obviously does.
4. **Security-relevant code says so**, e.g. `// Only what its owner may see goes out.` Reviewers and agents look for these.
5. **Prototype or temporary code is marked** `PROTOTYPE:` with what the real version will do.
6. **No commented-out code, no TODO without an issue number.**

## Writing style

- Plain English, short sentences, active voice. The same tone as the UI.
- Use glossary terms with their capital letter where the glossary has one (Metric, Prompt, View Link), and never the words listed under _Avoid_.
- In the user guide, a link to a page of the app is written as below. In the app's guide and Help panel it opens that page; on the docs site and elsewhere it is plain text. Only a fixed path (no `[id]`, query or `#`), checked by a test. Use it to answer "where do I …", not on every mention, and say so when the page is for Owners or Admins.

  ```md
  [Connections → Going out](app:/connectors/going-out)
  ```
- Say what a reader can do or needs to know; leave out how hard it was to build.
- Examples beat descriptions: show the request and the response, the command and its output.

## What enforces this

| Check | Runs | Catches |
| --- | --- | --- |
| ESLint doc rules (`eslint-plugin-jsdoc`, a header-comment rule) | Editor, optional pre-push hook, CI | Exported code without a doc comment, modules without a header |
| Vale with a Ziffr style | CI | Prose: _Avoid_ words from the glossary, passive voice, long sentences, in docs and UI strings |
| Reference generation | CI | Fails when generated reference is out of date with the code |
| Docs-touched check (`.github/scripts/docs-touched.sh`) | CI on pull requests | A change to the public surface (core exports, API routes, MCP tools, connector interface, migrations) without a matching change in docs, glossary or a release note |
| User guide checks (`scripts/guide-screens.test.mjs`, `scripts/guide-labels.mjs`, `.github/scripts/guide-touched.mjs`) | Tests, `pnpm precheck`, CI (`bookkeeping` job and pull requests) | A page no chapter describes, a chapter naming files that are gone, a chapter with no `covers:` line or naming a path or GLOSSARY term that does not exist, a bold label or quoted button, tab or menu name, in any chapter or any guide in `docs/guides`, that is in no string of the app (`scripts/guide-labels-allow.json` lists the deliberate exceptions, each with a reason), a changed screen whose chapter did not change (a line `No guide change: <reason>` in a commit message or the pull request description waives it; tests, generated files and comment-only changes ask for no chapter) |
| Docs audit (`scripts/docs-audit.mjs`) | A person, before a release | Chapters whose `screens:` or `covers:` code, or GLOSSARY terms, changed since the chapter last changed, and the pull requests that used `no-guide-change` with their reasons |
| Release-note check | CI on pull requests | A change to anything people use or run (not only docs, CI or agent settings) without a new file in `.changeset/`; the label `no-release-note` lets a maintainer waive it |
| Pull request template | Every pull request | The author confirms docs, glossary and ADR were considered |
| Claude review on pull requests | CI on pull requests | Comments that state the obvious, missing why-comments, wrong domain words |
| Claude Code hooks | While an agent works | The same lint and doc rules, before the agent finishes |

A check that cannot be automated goes into the pull request template rather than into this page alone.
