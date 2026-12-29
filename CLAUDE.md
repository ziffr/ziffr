@AGENTS.md

## Claude Code specifics

- Hooks in `.claude/settings.json` block edits to `.env*` and to existing migrations, fix lint on the files you edit, and run typecheck and lint before you stop when source files changed. If a hook reports a problem, fix it rather than working around it.
- Use the domain-modeling discipline for names: challenge a fuzzy term against `GLOSSARY.md` before inventing one.
- When you change who can see or do what, ask for a security review of the diff before calling it done.

## Several sessions at once

- Do not edit, commit or switch branches in the main checkout: every session and builder works in its own worktree.
- If `../ziffr-session-kit/coordination/board.md` exists, read it first and add what you are about to build.
- While a coordinator session is named there, only it adds `full-checks`, merges or updates a pull request branch: open the pull request and report it. A release holds all merges until it has started.
