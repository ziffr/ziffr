# The License file

A License is one line of text: a compact signed token (JWS, RFC 7515) with three parts joined by dots, `header.payload.signature`, each written in base64url. It says which features an Installation has and until when. It names the Installation ID and no person, company or address. Spec 0087 explains why; this page is the format.

## Header

Exactly the keys `alg` (always `EdDSA`), `typ` (`ziffr-license`) and `kid` (which key signed it). Any other key, or another `alg` (`HS256`, `RS256`, `none`), refuses the file. The header is at most 200 bytes.

## Payload

The payload is JSON of at most 6 KB with these claims; fields not named here are dropped.

| Claim | Meaning |
| --- | --- |
| `v` | Format version, always `1`. |
| `iss` | Always `ziffr`. |
| `sub` | `{ "kind": "installation" or "operator", "id": <Installation ID> }`. An operator License is the one Ziffr gives its own hosted Installations. |
| `iat`, `exp` | Issued and end time, in whole seconds since 1970. `exp` is after `iat`. |
| `jti` | The License's own id (a UUID). |
| `serial` | A whole number that goes up with each License for an Installation. |
| `catalogue` | The Catalogue version it was made from, or `null`. |
| `grants` | At most 50 of `{ "key", "value", "entry" }`. `value` is `true` or `false`, or a whole number from 0 to 1,000,000,000, or `-1` for no limit. `-1` is the only way to say no limit; `null` is refused. A key Ziffr does not know yet is kept and shown as "from a newer Ziffr". |
| `packs` | At most 50 of `{ "pack", "seller" }`. |

### Planned, not yet verified

`rel` (optional, only with `sub.kind` `installation`): an ISO date `YYYY-MM-DD`, the last Ziffr release date a perpetual License covers. A perpetual License has `exp` `4102444800` (1 January 2100). Spec 0087 D11 describes it; the verifier does not read it yet, and until it does the claim is dropped like any unknown field.

Every key, entry, pack and seller code matches `[a-z0-9_@.:-]{1,60}`. A grant key may appear once.

## What is checked

The file is at most 8 KB and made of exactly three base64url parts that re-encode to the same text. The signature is Ed25519 over `header.payload` as written, checked against the public keys built into Ziffr (a key can be revoked, and a License issued after its key's end date is refused). Then the claims are checked, and then time and number:

- `iat` is not more than one day ahead of the newer of this computer's clock and the newest License time seen before.
- The License has not ended more than 14 days ago. A License that has ended still counts for those 14 days (grace); the Installation reads the end as `exp` plus 14 days.
- The `serial` is not lower than the installed one. The same serial with the same `jti` changes nothing; the same serial with another `jti` is refused.

A stored License is verified again on every read. Any refusal, or any error while reading, means no License, never "everything on". A refusal changes nothing and is recorded in the Installation's audit with its code, never the file's text.

## Refusal codes

| Code | Meaning |
| --- | --- |
| `too_large`, `bad_shape`, `bad_encoding`, `header_too_large`, `payload_too_large` | The file is not shaped like a License. |
| `bad_header` | The header has other keys, or an algorithm other than `EdDSA`. |
| `unknown_key`, `revoked_key`, `key_expired`, `bad_key` | The signing key is not known, was revoked, had run out, or cannot be used. |
| `bad_signature` | The text was changed, or not signed by Ziffr. |
| `bad_claims` | A claim is missing or wrong (version, issuer, subject, `jti`, `serial`, times, grants or packs). |
| `wrong_installation` | The License is for another Installation ID. |
| `not_yet_valid` | `iat` is too far ahead. |
| `expired` | The License ended more than 14 days ago. |
| `older_number`, `number_reused` | A lower serial than the installed one, or the same serial with another `jti`. |
| `too_many` | More than 50 grants or packs. |
| `bad_grant`, `duplicate_grant`, `wrong_value` | A code outside the allowed characters, a grant key twice, or a value of the wrong kind or range. |
