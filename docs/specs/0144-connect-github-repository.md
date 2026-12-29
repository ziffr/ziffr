# 0144: Connect your GitHub repository

The GitHub repository Starter Kit (Pack `ziffr/github-repository`, bundled) is set up on one page, `/connect-github`, instead of the question screens.

## Decisions

- One Workspace per repository, named `owner/name`; `github_connections` records which repository and Feed a Workspace has.
- Only ticked Metrics are created; dashboards and the deck keep only the widgets and Slots that have one. The core enforces the Workspace Limit before anything is made.
- Ten numbers are preselected. The visitor numbers need a fine-grained GitHub token that stays in GitHub.
- The workflow file carries this Ziffr's address as the fallback of `vars.ZIFFR_URL`, pins `@ziffr/feed-github` 0.58.0 (published) and runs on the commit that adds it, with 364 days of history.
- The sender already skips a number Ziffr does not list without failing the run.
- Visitor notice: "add" when none arrived while others did (or after 3 days), "renew" after 4 silent days.

## Not covered

Changing or removing the repository of a Workspace.
