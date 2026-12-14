---
"@ziffr/web": minor
"@ziffr/showcase": minor
---

Self-hosters: `showcase apply --dry-run <name>` says what an apply of a Showcase File would do (which Workspaces would be built, rebuilt or left, and what differs from the live Version) without changing anything. `--expect-live <n>` makes an apply refuse, and change nothing, unless that Version is the live one. A Showcase can be linked to a repository and then takes files only from it, and a file's source is kept on its Version as stated.
