# @ziffr/agent: the Ziffr Sales Agent service

A small Node 22 service behind the website's chat widget (spec `docs/specs/0099-sales-agent.md`). It answers from Ziffr's published docs, offers next steps, and can store an address a visitor leaves in the form.

## Leaving an address (`POST /lead`)

- **Purposes:** `followup` (default, optional note) and `stay_in_touch` (needs `consent: true` and the current `consentTextId`).
- **Consent:** the sentence lives in `content/consent.json`. The row stores its id, the exact text and the time. The service sends no mail.
- **Address checks** (`src/email-check.ts`): format, disposable domains (`content/disposable-domains.txt`), suspicious and gibberish shapes, then MX (else A/AAAA) with a 2 s timeout. Disposable and suspicious addresses answer the generic `invalid_email`; a domain that takes no mail, and any internal or reserved name (never looked up), answer the same `invalid_email`; the lookup uses public DNS servers only (`DNS_SERVERS`, default 1.1.1.1 and 8.8.8.8); a DNS timeout accepts the address with `mx_checked = 0`.
- Refresh the disposable list rarely, by hand: `pnpm --filter @ziffr/agent build:disposable` (downloads once, commit the result).

## Scripts

All read `DB_PATH` (default `data/agent.sqlite`).

- `pnpm --filter @ziffr/agent leads:export [--all]` prints CSV to stdout: consented `stay_in_touch` rows by default, `--all` adds follow-up rows.
- `pnpm --filter @ziffr/agent leads:forget <email>` deletes every row of that address and prints how many.
- `pnpm --filter @ziffr/agent videos:refresh` reads each film's length from YouTube into `content/videos.json` (keeps the old value and warns on failure; fails only if no film could be read).
