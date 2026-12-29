# Marketplace contract

A **Marketplace** lists Starter Kits, hands them to Ziffr and takes new ones from the people who publish them. Read this page to build or run one: what it answers, what Ziffr and a person's browser send it, what it signs, and how to check your answers.

The checks are in [`@ziffr/pack`](../../packages/pack/README.md) (MIT), beside the Pack format (specs 0059, 0072 and 0073). The JSON Schema is [`marketplace.schema.json`](marketplace.schema.json). It is generated from the definitions the checks run, never edited by hand, and has one definition for each answer, request, message and statement.

## Check your answers

The same checks run in a program and on the command line.

1. Save one answer of your service in a file, for example `answer.json`.
2. Run the command with the kind of answer and, to check signatures too, your public keys (the 32 raw bytes in base64):

```sh skip="needs an answer file and keys of your own"
npx @ziffr/pack check-answer version answer.json --key <base64> --reserve-key <base64>
```

3. You see `answer.json: a valid version answer.` and the command ends with code 0. A refused answer prints each problem with its line and field, and ends with code 1.

For example, Northwind's version answer for `northwind/sales-basics`, with its signed statement, passes with its two public keys. The kinds are `packs`, `version`, `updates`, `updates-request`, `status` and `status-request`.

In a program:

```ts
import { checkMarketplaceAnswer } from "@ziffr/pack/marketplace";

const result = checkMarketplaceAnswer("version", body, { signing: [signingKey], reserve: [reserveKey] });
```

`readHandOver` holds a Hand-over's form and `Origin` header to the contract. The file in it is then checked as every Starter Kit (`checkPack`).

## The address

One https address, such as `https://marketplace.ziffr.net`. Every path on this page is under it. Ziffr follows no redirect, waits at most 10 seconds and takes only status 200: a 404 reads as "does not offer that Starter Kit or version (any more)", which is also the answer for a withdrawn version, anything else as "cannot be reached".

| Request | Answer | At most |
| --- | --- | --- |
| `GET v1/packs?q=…`, with definition `searchRequest` as its parameters | definition `packs` | 256 KiB; Ziffr reads the first 50 |
| `GET v1/packs/{handle}/{slug}/versions/{version}` | definition `version` | the file at most 1 MiB |
| `POST v1/updates` with definition `updatesRequest` | definition `updates` | 1 MiB; Ziffr reads the first 500 |
| `POST v1/publish/status` with definition `statusRequest` | definition `status` | 256 KiB |

With an empty `q`, `v1/packs` answers the newest Starter Kits, newest first.

## Search

A search is `GET v1/packs`. Every parameter may be left out, and none is sent twice. The definition `searchRequest` names them all.

| Parameter | What it asks |
| --- | --- |
| `q` | Words, matched against name, summary, author and tags |
| `ziffr` | The asker's Ziffr version |
| `function`, `industry`, `size`, `customer` | One Business Function, industry, employee band and segment, from the lists of a Starter Kit's `audience` |
| `tag` | One Starter Kit Tag, whatever its capitals |
| `madeFor` | `desktop` or `phone`: only the Starter Kits whose publisher says they made them for that size of screen |
| `firstSteps=true` | Only the ready-made sets of First Steps |

- All chosen filters must fit. A Starter Kit whose audience names other values for a chosen filter is left out. A Starter Kit that names nothing for one stays, after the Starter Kits that name every chosen filter; among those after, the ones naming more of the chosen filters come first.
- Filters and order apply before the list is cut to 50.
- The list without a search (no parameter but `ziffr`) holds every featured Starter Kit, even one older than the newest 50.
- **No version an asker cannot read.** A Starter Kit is named in its newest version whose `ziffr` minimum the asker meets, here and in `v1/updates`, and left out when it has none. A search without `ziffr` counts as Ziffr 0.21.0, the last release before Starter Kit Tags. Publishing a version with tags therefore never takes the older one away.
- An older Ziffr sends none of the new parameters and ignores the listing fields it does not know.

## Web pages

A Marketplace also serves two pages that people open in a browser.

| Page | Address |
| --- | --- |
| A Starter Kit's page | `packs/{handle}/{slug}` |
| The form that reports a Starter Kit | `packs/{handle}/{slug}/report?version={version}` |

A third page, `publish`, receives a [Hand-over](#publishing-the-hand-over).

## Listings

```json
{ "packs": [ { "id": "northwind/sales-basics", "name": "Sales basics", "summary": "Orders and revenue each week.", "author": "Northwind", "license": "MIT", "version": "1.0.0" } ] }
```

A listing may add these fields, all optional:

| Field | What it holds |
| --- | --- |
| `newCreator` | `true` for a new creator |
| `description` | Only when the moderator replaced the Starter Kit's description: their words, plain text, as long as a Starter Kit's `summary` at most and never empty. `summary` and the signed file stay the publisher's |
| `audience` | The manifest's `audience` |
| `tags` | The manifest's Starter Kit Tags, at most 5 |
| `madeFor` | As the manifest's `madeFor`: the publisher's own statement, which nobody checks |
| `firstSteps` | `true` for a ready-made set of First Steps |
| `topics` | The First Steps topics the Starter Kit serves |
| `featured` | `{ "rank": 1, "line": "Why it is featured." }`: rank 1 to 3, each once, the line plain text of at most 140 characters. Never a withdrawn Starter Kit |

Ziffr drops an audience key or topic it does not know, a malformed `description`, malformed or surplus tags, an unknown size in `madeFor`, a malformed `featured` and any beyond the third, and keeps the Starter Kit. The signed file, not the listing, says what a Starter Kit is.

A listing also names its pictures: `icon` (square) and `screenshots` (at most 8, each with `path`, and optionally `alt` and `phone`, the first one for a card). Each is a path under the Marketplace's address, never a whole address: `pictures/{number}` (added by the publisher), `shots/{name}.webp` (Ziffr's own) or `packs/{handle}/{slug}/logo?version={version}`. Pictures are in no signed file, so a reader treats them as untrusted: it accepts PNG, JPEG and WebP only, judged by content and never SVG, and limits their size and number.

## Signed download

`GET packs/{handle}/{slug}/download?version={version}&signed=1` answers a `ziffr.pack-download/1` file: the Pack file's exact text, the statement about it, its signature and any key revocations (definition `download`). An Installation that cannot reach the Marketplace verifies it as it verifies a version answer. Without `signed`, the address answers the Pack file alone, as before.

A listing may also carry `price` (as in `ziffr.pack/8`), `priceDescription` and `trialDays`, which only a partner's Starter Kit has. The licenses offered are `CC-BY-4.0` and `MIT`, and `Ziffr-Pack-1.0` only with a `price`. Ziffr drops a listing that does not pass and ignores fields it does not know.

## Ratings, comments and counts

A listing may carry `installs`, `favourites`, `ratingCount`, `ratingAverage` and `commentCount`; an older service sends none of them. `GET v1/packs/{handle}/{slug}/comments?page=N` answers one page of a Starter Kit's Comments, and `POST v1/signals` takes an anonymous Signal. The full contract is [spec 0141](../specs/0141-starter-kit-ratings-and-comments.md).

## The partner lead

A version answer for a partner's Starter Kit names the `partner`. Ziffr names the partner to the person only when the signed statement about the file names the same one, and sends that name back in the lead; a Marketplace refuses a lead for another partner. `trialEndsOn` is the last trial day the installing Workspace was given. A priced Starter Kit is installed, or a free one updated to a priced version, only when the person agreed, so one whose statement names no `partner` cannot be installed; a free one installs either way. A Practice Workspace and a Showcase send no lead and install without it. If the person agrees while adding it, Ziffr sends `POST v1/leads` with `{ "id", "name", "email", "consent": true, "partner", "trialEndsOn"? }` (at most 2 KB), the name and address read from that person's own profile. Any 2xx answer is taken; a failure changes nothing about the installation and is not retried.

## A version, and the signed statement

```json
{ "file": "{\"format\":\"ziffr.pack/1\", …}", "statement": "{\"format\":\"ziffr.pack-signature/1\", …}", "signature": "…==", "revocations": [] }
```

A file that lists flows (`ziffr.pack/9`) comes with `flows`, an array of `{ "file", "text" }`; the signed download has the same field. Ziffr refuses the answer unless the flows are exactly those the file lists, each with its SHA-256 and passing the kit checks (`checkCarriedFlows`), so the signature covers them.

`file` is the Starter Kit file's exact text; one that holds half a character (a lone surrogate) is refused before it is hashed. `statement` is the exact text that was signed, and `signature` is its Ed25519 signature in base64. The statement reads:

```json
{ "format": "ziffr.pack-signature/1", "id": "northwind/sales-basics", "version": "1.0.0", "sha256": "…", "key": "…", "signed": "2026-11-26T09:00:00Z", "reviewed": false }
```

| Field | What it is |
| --- | --- |
| `id`, `version` | The Starter Kit and version of the file |
| `sha256` | The SHA-256 of the file's bytes in UTF-8, in hex |
| `key` | The id of the key that signed: the first 32 hex characters of the SHA-256 of its 32 raw bytes |
| `signed` | The moment of signing, in UTC |
| `reviewed` | `true` only when a moderator looked at this version |

The statement of a Starter Kit a partner published with a price or links also has `partner`, the name of who published it. The statement holds no other field. A signature says where a file came from. The checks Ziffr runs on every Starter Kit are the protection.

Ziffr takes a file when, in this order:

1. a key it trusts signed the statement's exact bytes;
2. that key is not revoked;
3. it is a signing key, or a reserve key that has revoked a key;
4. the statement names that key, and the id, version and SHA-256 of the file asked for;
5. the file passes the Starter Kit checks.

## Keys and revocations

A reader trusts public keys, each with a part: the **signing** key signs statements; the **reserve** key stays unused until the signing key must be taken out of use. Only the reserve key can do that, with a revocation. The `version` and `updates` answers carry up to 10 in `revocations`:

```json
{ "statement": "{\"format\":\"ziffr.key-revocation/1\",\"key\":\"…\",\"signed\":\"2026-11-26T09:00:00Z\"}", "signature": "…==" }
```

A revocation signed by any other key, or naming a reserve key, counts for nothing. Ziffr keeps a revocation that holds and refuses that key's statements from then on. After a revocation the reserve key signs statements, so a Marketplace signs every published version and every withdrawal again and sends the revocation with each answer.

## The updates question

Ziffr asks at most once a day, for the whole Installation. It sends its version and the Starter Kits installed from the Marketplace, each once with its oldest installed version, and nothing else.

```json
{ "updates": [ { "id": "ziffr/sales", "version": "1.2.0" } ], "withdrawals": [ { "statement": "{\"format\":\"ziffr.pack-withdrawal/1\", …}", "signature": "…==" } ] }
```

## Withdrawals

A Starter Kit is withdrawn, and a withdrawal is taken back, only by a signed statement. `withdrawals` carries, for each asked Starter Kit that was ever withdrawn, its newest one:

```json
{ "format": "ziffr.pack-withdrawal/1", "id": "someone/club", "state": "withdrawn", "reason": "It copied another Pack.", "sequence": 1795683600, "key": "…", "signed": "2026-11-26T09:00:00Z" }
```

| Field | What it is |
| --- | --- |
| `id` | The Starter Kit |
| `state` | `withdrawn`, or `restored` when the withdrawal is taken back |
| `reason` | With `withdrawn` only: plain text of at most 200 characters, with no markup and no web address |
| `sequence` | A whole number, higher in every later statement about the same Starter Kit. A service may use the moment of signing in seconds, or one more than its last number when that is higher |
| `key`, `signed` | As in the statement about a file |

Ed25519 signs the statement's exact bytes, and the same keys count as for a file: a signing key that is not revoked, or a reserve key that has revoked one.

Ziffr keeps the statement with the highest sequence it has seen for each Starter Kit it asks about. An answer that leaves a Starter Kit out, or repeats an older statement, changes nothing: only a newer statement does. A statement signed by a key revoked since is no longer believed, and a statement of a trusted key replaces it whatever its sequence, so after a revocation a Marketplace signs every withdrawal and restoration again, as it does every version.

A withdrawn Starter Kit has no update, and its version requests answer 404.

## Publishing: the Hand-over

A person can publish from Ziffr without giving Ziffr a Marketplace password or session. The page hands the Starter Kit file to the Marketplace in a new window, the person confirms there, and the page gets a **Status Key** to follow that one Hand-over. What a page and a service need for this is in `@ziffr/pack/marketplace-publish`, which also runs in a browser.

On the person's click the page opens a window under a new name and submits a form into it:

`POST publish`, `application/x-www-form-urlencoded`, these fields, each once and no other (definition `handOver`); `flows` only for a file that lists flows:

| Field | What it is |
| --- | --- |
| `format` | `ziffr.pack-hand-over/1` |
| `pack` | The Starter Kit file's bytes in UTF-8, in base64url without padding. The file is at most 1 MiB |
| `origin` | The origin of the sending page, as `location.origin` gives it |
| `nonce` | 32 new random bytes in base64url (43 characters) |
| `flows` | For a `ziffr.pack/9` file: a JSON array of `{ "file", "text" }` in UTF-8, in base64url. At most 30 flows of 512 KiB, 2 MiB together. The service holds them to the file with `checkCarriedFlows` |

The reasons for these rules:

| Rule | Why |
| --- | --- |
| The file travels in base64url | A browser rewrites the line breaks of a form's text, which would change the file and its SHA-256 |
| The body is at most 6,996,992 bytes (`HAND_OVER_LIMITS.bodyBytes`). A larger one is refused (413) before it is read whole, and too many Hand-overs are refused (429) | The request needs no account |
| The request needs no cookie and no Ziffr credential, and publishes nothing | It comes from another site, from an Installation the Marketplace does not know, and any site can send one |
| `origin` is `https`, or `http` on `localhost`, `127.0.0.1` or `[::1]` | On a plain `http` page elsewhere, anyone on the way could change the file or take the key. An Installation reached that way cannot publish: its owner downloads the file and uploads it on the Marketplace |
| The request's `Origin` header equals `origin`. A missing or `null` header is refused | In a browser, the Status Key then goes only to the site that sent the file. This holds for browsers only: a program can write any header and post a file under any origin. The check protects people's browsers, and the [window's cookie](#the-window) keeps a program's Hand-over from reaching anyone else. The sending page's referrer policy must send its origin: under `no-referrer` or `same-origin` the browser sends `null` |

### The window

**Only the browser that posted continues a Hand-over.** The Marketplace answers `POST publish` with the page itself, not a redirect, and sets a cookie on that answer:

```text
Set-Cookie: __Host-hand-over-<id>=<value>; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=3600
```

- `<value>` is 32 new random bytes, kept with that one Hand-over. `<id>` is the Hand-over's own, so that two windows do not replace each other's cookie. The cookie has no `Domain`, nothing else sets or renews it, and its value stands in no address and no page.
- A browser keeps this cookie from the answer to a form that another site posted into a window, and sends it with every later step, which comes from the Marketplace's own pages. `SameSite=Strict` may leave it out on a page reached from another site, and `__Host-` stops another subdomain from planting one.
- Every later step checks that the request carries the cookie of the Hand-over it names, with the value kept: showing the file, asking for and entering the mailed code, signing in, choosing the handle, setting up the authenticator app, confirming, and every page that sends the Status Key message. Without it the Marketplace answers as for a Hand-over it never had.
- So a waiting Hand-over is never reachable by a link that works in another browser, also not after a reload or the email-code step. The mailed code is typed into this window and the email holds no link to the Hand-over. Being signed in does not replace the cookie, and no account lists a Hand-over nobody confirmed.

What else a person and the sending page can count on:

- The Marketplace keeps a file nobody confirmed for one hour. It lists nothing and sends nobody a message.
- It runs the publication checks first. A file that fails them gets its problems shown, no code is asked for and no Status Key is sent.
- It shows which site sent the file, and the Starter Kit's id, name, version and contents as received.
- Before the person confirms, it says that the sending site will learn their handle: from then on the status answer's `id` holds it.
- The first time, it confirms the email address with a mailed code, lets the person choose a handle and sets up an authenticator app with backup codes.
- It publishes only after a 6-digit code, every time. Being signed in never confirms anything by itself, so a page that hands over somebody's file still needs that person to read it and enter a code.
- Its pages refuse to be shown in a frame (`frame-ancestors 'none'`), so no other site can lay its own page over the code field.
- Its pages send no `Cross-Origin-Opener-Policy` other than `unsafe-none`, which would cut the window off from the page that opened it.

A window opened this way can send the page that opened it to another address. A sender that wants to be safe from a Marketplace that was broken into submits the form from a page of its own that holds nothing.

### The Status Key message

Once the checks pass, and before the code, the window sends the opening page a message with `postMessage`: a JSON text (definition `statusKeyMessage`), sent to the checked `origin` and never to `*`.

```json
{ "format": "ziffr.pack-status-key/1", "nonce": "…", "statusKey": "…" }
```

The window may send it again, for example after the person confirmed. It is sent early so that a page can show that a version waits for the person, also when they close the window.

The page takes a message only when all of this holds (`readStatusKeyMessage`):

1. `event.source` is the window it opened;
2. `event.origin` is the origin of the Marketplace's address;
3. `event.data` is a string of at most 512 bytes that reads as this message, with no other field and none twice;
4. `nonce` is the one of the Hand-over that waits.

The nonce ties a key to one click, so a message from an earlier window counts for nothing. Of several messages that hold, the latest counts: reloading the window sends the form again, which is a new Hand-over with a new key. The page stops listening when the window closes.

A **Status Key** is 32 random bytes in base64url (43 characters), new for each Hand-over. It reads the status of that one Hand-over and allows nothing else: it publishes, changes and withdraws nothing. It never stands in an address, so it does not reach logs and browser history that way. A sender's server checks its shape again before it keeps it.

## Publishing: a handle not chosen yet

A person's first Starter Kit is made before they have a handle. Its id is `unpublished/<slug>`. When the person confirms, the Marketplace puts their handle in the place of `unpublished` and **changes no other byte**, so both sides compute the same SHA-256 (`packWithHandle`). The id is written once in the file, as plain JSON. The Marketplace gives `unpublished` to nobody. Every other handle in a handed-over file must be the publisher's own.

## Publishing: the status

The sender's server asks, with the key in the body and nothing else about the person or their Workspace:

```json
{ "statusKey": "…" }
```

The answer (definition `status`) names the state, and the file it is about:

| `state` | Meaning | Also holds |
| --- | --- | --- |
| `waiting-for-person` | The person has not confirmed yet | |
| `waiting-for-signer` | Confirmed, not signed yet | |
| `waiting-for-release` | A `ziffr/` Starter Kit that waits for its release on GitHub | |
| `held` | Held for a closer look | `reasons`: 1 to 10, plain text of at most 200 characters, with no markup and no web address |
| `refused` | Not published | `findings`: 1 to 50, each `path` (at most 200 characters), `message` (at most 300) and, when known, `line` |
| `published` | Signed and listed | |
| `withdrawn` | Withdrawn after it was published | `reason`: plain text of at most 200 characters |
| `expired` | Nobody confirmed in time, and the file is gone | Nothing else |

Every state but `expired` holds `id`, `version` and `sha256`.

```json
{ "state": "held", "id": "someone/club", "version": "1.0.0", "sha256": "…", "reasons": ["The first Pack of a new creator."] }
```

The answer holds no other field. A status 404 means the Marketplace does not know the key, or no longer does.

`checkHandOverStatus(answer, file)` holds an answer to the contract and to the exact text that was handed over: the same version, the same id or a handle put in the place of `unpublished`, and the SHA-256 that follows from it. It also answers with the file as the Marketplace now holds it.

- **The status is not signed.** It says what to show and decides nothing else: nothing is installed, withdrawn or trusted because of it. Installing and withdrawing still take a [signed statement](#a-version-and-the-signed-statement).
- **No answer holds an address.** Ziffr links to the release page under an address of its own. The fingerprint the owner compares there is the one Ziffr computes from its own file.
- **Findings and reasons are text.** A finding may quote the file, so it is shown as plain text and nothing in it becomes a link.

## Related

- [Starter Kits in the user guide](../user-guide/23-starter-kits.md)
- [Marketplace guide](../guides/marketplace-guide.md)
- [Pack format and checks](../../packages/pack/README.md)
- [Self-hosting guide](../guides/self-hosting.md)
