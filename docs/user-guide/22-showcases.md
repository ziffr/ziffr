<!-- part: Screen by screen -->
<!-- screens: apps/web/src/app/showcase/partner/** -->
<!-- covers: packages/core/src/showcase-partner-page.ts, packages/core/src/showcase-service.ts, packages/core/src/showcase-keys.ts, packages/core/src/showcase-word-api.ts; terms: Showcase Partner, Showcase Admin, Showcase Builder, Showcase Key, Access Word -->
# Showcases

People of a **Showcase Partner** manage their Showcases at `/showcase/partner`. Only they see it, and only on an Installation set up for Showcases.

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
