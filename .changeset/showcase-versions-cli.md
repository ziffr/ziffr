---
"@ziffr/showcase": minor
---

The Showcase command lists a Showcase's Versions (`showcase versions`), says in plain words what two of them build differently (`showcase diff`) and shows where the live one came from in `status` and `list`. For a pipeline on the main branch there is one command, `showcase apply-from-git`: it reads the repository and commit from GitHub or GitLab, refuses a run that is older than the live Version, applies, waits and reads the Showcase back. `--format github` prints results as annotations.
