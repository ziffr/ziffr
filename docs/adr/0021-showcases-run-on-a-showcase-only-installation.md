# Showcases run on a Showcase-only Installation of their own, with an Outbox for a mail that never leaves

Showcases (spec 0098) are made-up Organisations built from a Showcase File to show Ziffr to one prospect. The Showcase service (spec 0101) lets Showcase Partners, Ziffr staff and consulting firms, build them with a Showcase Key. **Hosted Showcases run on a Showcase-only Installation of their own (`ZIFFR_SHOWCASE_ONLY`), never on the production box or database, and that Installation sends nothing and calls nothing outside.**

In code, not by good habit, `ZIFFR_SHOWCASE_ONLY` makes three things impossible:

- No sign-up and no trial, and no Workspace that the Showcase Runner did not make (a plain `createWorkspace` is refused).
- The mail transport is replaced by the Outbox: every send function ends in the Outbox, and no SMTP, SES, Slack, Teams, Telegram or WhatsApp call exists on this Installation. A Builder's real address cannot be spammed and a made-up address cannot be mailed, even by a bug.
- No outbound fetch for Feeds, Spreadsheet Links, Webhooks, Calendar Links, Connectors or the Marketplace. The network of the stack has no outbound route either, as a second lock.

It has its own domain, so a session of a Showcase can never be sent to the real app and the real app's cookies never reach it. It is pinned to a release and needs no backup: everything on it can be rebuilt from the Partners' folders. A warning a Builder needs (expiry, key expiry) is shown on the screen or printed by the command, never mailed.

## The one allowed outbound call

Spec 0102 (Showcases from git) adds one narrow exception, confirmed by the owner on 2026-12-10. To check a GitHub OIDC token, the Installation fetches GitHub's published signing keys: one function, one `GET` of the fixed address `https://token.actions.githubusercontent.com/.well-known/jwks`, with no request data, a timeout, a size cap of 64 KB and a cache. The host is written in code, not in a setting, and the function is the single named entry in the test of every send and fetch function. Nothing else leaves the Installation, and no secret, token, Showcase Key or Showcase data is sent. Where an Installation does not allow this call, OIDC is off and Showcase Keys are the only way in.

## Considered Options

- **Showcases beside real Workspaces on the production Installation:** rejected. Showcases create people and Workspaces on request of outside programs; a mistake or an abuse would sit in the same database as real customers' numbers, and a made-up address could be mailed.
- **Real mail with a blocklist for `.invalid` addresses:** rejected. A list can be wrong; an Installation with no transport cannot send.
- **A Showcase Builder gets expiry warnings by email:** rejected for now (owner to confirm in spec 0101). The warning is where the Builder already looks, and "nothing leaves" is worth more than a reminder.
- **Ziffr runs Showcases only for its own staff:** rejected. Consulting firms showing Ziffr to their clients are the point of the Partner layer. A firm that wants more control runs its own Installation with the same code (spec 0101 decision 44).

## Consequences

- No mail from a Showcase, ever: a Builder signs in with a one-time link and not with a mailed one, and a feature that needs a real send cannot be shown in a Showcase.
- A second Installation to run, update and pay for, in return for a blast radius that holds only made-up numbers.
- Every new send or fetch function must end in the Outbox or be refused on this Installation; a test lists them, so a forgotten one fails the build.
- A self-hosted firm may switch Showcases on beside real Workspaces, but the guide recommends a Showcase-only Installation, and the firm answers for its own mail and data.
- **Changing any of this is a new ADR:** a Showcase Installation that sends mail or calls outside, or Showcases on the production database.
