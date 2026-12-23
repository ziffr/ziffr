<!-- part: Screen by screen -->
<!-- screens: apps/web/src/app/showcase/partner/** -->
<!-- covers: packages/core/src/showcase-partner-page.ts, packages/core/src/showcase-service.ts, packages/core/src/showcase-keys.ts, packages/core/src/showcase-word-api.ts, packages/core/src/showcase-partner-signin.ts; terms: Showcase Partner, Showcase Admin, Showcase Builder, Showcase Key, Access Word -->
# Showcases

People of a **Showcase Partner** manage their Showcases at `/showcase/partner`. Only they see it, and only on an Installation set up for Showcases.

**Signing in.** A Showcase Installation takes no password and sends no mail. Run `showcase login` with your Key: it prints a link that works once, for ten minutes. Open it, press **Sign in** (opening the link alone does nothing, so a mail scanner cannot use it up) and the screen opens for eight hours. It opens this screen for you and your Partner and nothing else. The screen opened this way can do what the Key can do, no more: it makes no Key, manages no people and lists neither, so Admins do that with the Showcase command. **Sign out** ends it at once; revoking the Key, removing you from the Partner, blocking you or pausing the Partner closes it too. Only a Key with every scope, not limited to one Showcase, can make the link.

**Your Showcases** lists each Showcase with its state and the days it has left. Open one to see:

- **Extend by 30 days**, up to 180 days from the start.
- **Access Words**: each by label, who it opens, last use and uses, never the word itself. **Make an Access Word** shows the new word once: copy it then. **Revoke** ends it.
- **Visits** of the last 90 days: devices, pages and the latest ten. No visitor's name or address is kept.
- "Delete this Showcase", then **Delete for good**. It is refused while its companies still stand.

**Showcase Keys** lists Keys by their first characters, never the secret. A Showcase Builder sees their own, a Showcase Admin all of the Partner's. **Revoke** ends one. **People** (Admins) lists the Partner's people.

A Showcase Builder may extend or delete any of the Partner's Showcases, not only their own. You see only your own Partner. Making Keys and adding people stay with the Showcase command for now.

## Upload a Showcase File

**Upload a Showcase File** (a link above your Showcases) takes a zip of your folder or a JSON bundle, up to 3.9 MB here; bigger files go with the Showcase command.

1. Choose the Showcase and the file.
2. **Check only** reads the file and lists every mistake: the path in the file, what is wrong, what is allowed and how to fix it. Nothing is stored.
3. **Check and build** stores a file without mistakes and starts the build. The line beneath says **Waiting its turn**, **Building** with how far it is, **Done** or **Failed** with the reason.
4. When it is done, open the Showcase to make Access Words and read its visits.

Your Partner's limits hold here as everywhere: the number of uploads and builds an hour, and of Workspaces. A refusal says which one. A Showcase that is not your Partner's cannot be chosen.

### Proposed against built numbers

A Showcase File may hold the key numbers the interview proposed (`proposal`), and each Metric built from one carries its number (`proposed`). Where your Partner records them, a build keeps, for each, the industry, what the Showcase is for, name, unit, direction, and whether it was kept, changed, removed or added. A number whose name holds a word of a made-up company or person of the file is left out. Recording is off until the operator switches it on for your Partner; a new build replaces what was kept, and deleting the Showcase removes it. It never appears in the handover document.

## Go back to an older Version, or hold one

Every build of a Showcase is a **Version**. If the newest one is wrong, the Showcase command can apply an older one again (`showcase rollback <name> <version>`): it becomes a new Version and the old one stays. Only the files of the newest ten Versions and of **pinned** ones are kept; a rollback to a Version whose file is gone says so and changes nothing.

`showcase pin <name> <version>` keeps a Version (three at most) and **holds** the Showcase: what is live stays, and a file pushed meanwhile is checked and kept, but not built. `showcase unpin` or `showcase unhold` ends the hold and builds the newest waiting file once.

`showcase versions <name>` lists the Versions with where each came from, and `showcase diff <name> live previous` says in plain words what two of them build differently. A pipeline on the main branch uses `showcase apply-from-git`, which refuses a run older than the live Version.

## The Showcase skill that updates itself

The skill that teaches Claude to write a Showcase File is installed once and never again. Run `showcase skill install` (in a project folder, or with `--user` for all your projects): it writes a tiny stub whose only job is to run `showcase skill print` and follow what it prints. That text is always the current one: with a Showcase Key at hand (key file or environment) the command asks the Showcase server for it, otherwise it prints the copy packaged with your installed command. If the server cannot be asked, you get the packaged copy and a note saying so. `showcase skill version` tells you which version is in use and where it came from. The text is only printed, never run by the command. It tells you which text it got: the basic text everyone gets, or the richer text your operator serves to a Partner's own Showcase Key; when the version changes, it says so.

Without the command, a Claude Code plugin with the same stub (`packages/showcase/plugin`) can be hosted by a marketplace repository and installed once. Leave its version out of the manifest so the commit decides; the stub keeps the text current either way.

## Numbers usually asked for

`showcase kpis --industry retail --use-type company-dashboard` lists numbers usually asked for in an industry and kind of use, so an interview can propose them; `--function finance` narrows it to one business function. Each line says where it comes from. A suggestion is never taken over by itself: the person agrees or changes it. The list is empty where your operator keeps none, or your Key is not a Partner's own.
