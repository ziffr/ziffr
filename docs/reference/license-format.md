# The License file

A License is one line of text that says which paid features an Installation has and until when. Read this page to install one, to read its contents or to find out why a file was refused.

The text is a compact signed token (JWS, RFC 7515) with three parts joined by dots, `header.payload.signature`, each in base64url. It names the Installation ID and no person, company or address. Spec 0087 explains why.

## Install a License

Only an Installation Admin can do this.

1. Open [License](https://app.ziffr.net/installation/license). Copy the **Installation ID** if you need one for a new License.
2. Under **Upload a License**, choose the **License file** or use **Or paste its text**, then choose **Install**.
3. The page shows **Valid**, the License's number and end date, and what it gives. If the file is refused, the reason shows at the top and under **Last file refused**.

While a version does not enforce licensing, the page says so and every feature stays on.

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
| `rel` | Optional, only with `sub.kind` `installation`. An ISO date `YYYY-MM-DD` (UTC): an optional limit: the last Ziffr release date the License covers. A License without `rel` covers every release, and Ziffr does not set `rel` on a new perpetual License. A perpetual License has `exp` `4102444800` (1 January 2100), so its grace never starts. |

### The release date `rel`

`rel` must be a real calendar date written exactly as `YYYY-MM-DD`, and not before the day of `iat`. A malformed `rel`, or `rel` on an operator License (hosted Installations never get a perpetual License), refuses the whole file with `bad_release_date`. A License without `rel` covers all releases, which is how a new perpetual License is made.

Each Ziffr build knows the day it was released (written into a generated source file at build time by the Release workflow; no environment variable can change it). When a License carries `rel`, a build released after it is newer than the License covers: the License stays installed and verified, but it grants nothing beyond the free features, and nothing that exists is removed. A build with no stamped date (development, tests) counts as covered. The License page says which of the two applies. Spec 0087 D11.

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
| `bad_release_date` | `rel` is not a real date written `YYYY-MM-DD`, is before the day of `iat`, or is on an operator License. |
| `wrong_installation` | The License is for another Installation ID. |
| `not_yet_valid` | `iat` is too far ahead. |
| `expired` | The License ended more than 14 days ago. |
| `older_number`, `number_reused` | A lower serial than the installed one, or the same serial with another `jti`. |
| `too_many` | More than 50 grants or packs. |
| `bad_grant`, `duplicate_grant`, `wrong_value` | A code outside the allowed characters, a grant key twice, or a value of the wrong kind or range. |

## Related

- [Self-hosting guide](../guides/self-hosting.md)
