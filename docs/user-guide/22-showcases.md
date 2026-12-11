<!-- part: Screen by screen -->
<!-- screens: apps/web/src/app/showcase/partner/** -->
<!-- covers: packages/core/src/showcase-partner-page.ts, packages/core/src/showcase-service.ts, packages/core/src/showcase-keys.ts, packages/core/src/showcase-word-api.ts, packages/core/src/showcase-partner-signin.ts; terms: Showcase Partner, Showcase Admin, Showcase Builder, Showcase Key, Access Word -->
# Showcases

People of a **Showcase Partner** manage their Showcases at `/showcase/partner`. Only they see it, and only on an Installation set up for Showcases.

**Signing in.** A Showcase Installation takes no password and sends no mail. Run `showcase login` with your Key: it prints a link that works once, for ten minutes. Open it, press **Sign in** (opening the link alone does nothing, so a mail scanner cannot use it up) and the screen opens for eight hours. It opens this screen for you and your Partner and nothing else. The screen opened this way can do what the Key can do, no more: it makes no Key and manages no people, so Admins do that with the Showcase command. **Sign out** ends it at once; revoking the Key, removing you from the Partner, blocking you or pausing the Partner closes it too. Only a Key with every scope, not limited to one Showcase, can make the link.

**Your Showcases** lists each Showcase with its state and the days it has left. Open one to see:

- **Extend by 30 days**, up to 180 days from the start.
- **Access Words**: each by label, who it opens, last use and uses, never the word itself. **Make an Access Word** shows the new word once: copy it then. **Revoke** ends it.
- **Visits** of the last 90 days: devices, pages and the latest ten. No visitor's name or address is kept.
- "Delete this Showcase", then **Delete for good**. It is refused while its companies still stand.

**Showcase Keys** lists Keys by their first characters, never the secret. A Showcase Builder sees their own, a Showcase Admin all of the Partner's. **Revoke** ends one. **People** (Admins) lists the Partner's people.

A Showcase Builder may extend or delete any of the Partner's Showcases, not only their own. You see only your own Partner. Making Keys, adding people and uploading a file stay with the Showcase command for now.
