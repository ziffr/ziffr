## What and why

<!-- What changes for users or contributors, and why. Link the issue. -->

## Evidence

<!-- Screenshots before and after for UI changes. Test output or steps for the rest. -->

## Checklist

- [ ] Uses glossary terms; `GLOSSARY.md` updated if a concept is new or changed
- [ ] ADR added if the decision is hard to reverse, surprising and a real trade-off
- [ ] Exported code has doc comments; modules have a header comment; comments say why
- [ ] The user guide's chapter updated for every screen changed (`docs/user-guide`; or a line `No guide change: <why>` in a commit message or here, only when people see no difference)
- [ ] Guides updated, and a release note in `.changeset/` (`pnpm changeset`) for anything users or self-hosters notice (not for tests, docs or comments)
- [ ] Tests added or changed; typecheck and lint pass
- [ ] Migrations are new files only; nothing merged was edited

## Heavy checks

<!-- Open without the label `full-checks`. Add it when you would merge now (pre-push list clean, review done): `scripts/ready-to-merge.sh <pr-number>`. A fix after the heavy run means a new heavy run, so batch fixes. -->

## Security impact

<!-- Answer each, "no" is a fine answer. -->

- New way to read or change data? Through the core, with a permission check?
- Changes who can see what (Shares, Groups, Tokens, Stand-ins, View Links)?
- New public surface (API route, MCP tool, connector, link)?
