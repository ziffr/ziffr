# 0111a: Signed move files (addendum to spec 0111)

**Status:** draft, 2026-12-14. Owner question: the file's digest catches damage but not tampering, because anyone who edits the file can recompute the digest. The owner wants the file signed. This addendum adds one signature to the header that [spec 0111](0111-move-a-customer.md) defines, for the Workspace Export and the Organisation Export (and the Person Move). It reopens none of 0111's decisions: an Organisation Export is made by an Organisation Admin who is also Owner of every Workspace in it; an Installation Admin never exports a customer's content; import into hosted Ziffr is by a Ziffr Cloud operator for a paid customer; no passphrase encryption by default. Nothing is built.

## The problem in plain words

The header has `protection` and a `digest` (SHA-256 of everything after the header line). The import checks the digest before it reads a record (`workspace-export-file.ts`; the Organisation manifest lists a digest per Workspace file, `organisation-archive.ts`). That finds a file that was cut off or damaged. It finds nothing against a person who changes a value or a Contact address and then writes the new digest into the header: the file still passes. For a move into hosted Ziffr this matters, because an operator imports it for a paying customer and the Audit Log then says the file is "the customer's".

## The design

**The exporting Installation signs the file with its own long-lived signing key.** A signature proves two things: the file was made by the Installation that holds that key, and nothing was changed since.

- **Algorithm: Ed25519** through Node's built-in `node:crypto` (`generateKeyPairSync`, `sign`, `verify`). No new dependency (the core already uses `node:crypto` for the digest), small keys and signatures (32 and 64 bytes), fast, and there is no choice of curve, padding or hash to get wrong. Alternative: ECDSA P-256, which is also in `node:crypto`; it is more widely supported by outside tools, but its signatures need a good random number every time and have more settings. We pick Ed25519 and name the algorithm in the header (`ed25519`), so another can be added without a new file version.
- **What is signed** is one small text, never the whole file again: the file's format and version, `exportedAt`, the source Installation id (`installation_identity`), the kind (Workspace, Organisation or Person), the Organisation and Workspace labels the header names, `protection`, `partial` and the `digest`. Because the digest is inside, the body is covered; because the other header fields are inside, a changed header (another Workspace name, a newer date, `protection` switched) is caught as well. The text is written in one fixed, versioned form (`ziffr-move-sign/1`, fields in a fixed order, length-prefixed), so no two different headers give the same text.
- **The header gains** `signature`: `{ algorithm, keyId, publicKey, value }`. `keyId` is the fingerprint of the public key (SHA-256 of its raw bytes, shown as groups of 4 hex digits, first 32 digits). The public key is in the file, so an old file stays verifiable without the source.
- **Organisation Export:** the manifest is signed the same way and already lists the digest of each Workspace file, so one signature covers the set. Each Workspace file is also signed by the same key, so a file taken out of the set still shows its signer. A file added to the set that the manifest does not list is refused (as today).
- **Person Move:** the same signature, by the same key.

## What the import does

1. Reads the first line, checks `protection` (as today), then the **digest** (as today), then the **signature**, all **before any record is read**. Order: protection, digest, signature, records.
2. Shows one of three lines, on the import page and in the dry run's report: **"Signed by Installation `1a2b 3c4d …`, unchanged since <exportedAt>"**, **"Not signed"**, or **"The signature does not match: refused"**. A mismatch, an unknown `algorithm` or a malformed key is refused in words ("This file was signed in a way this Ziffr does not know, so it cannot check it. Open it with a newer Ziffr.") and nothing is made.
3. The operator import page shows the signer's fingerprint **next to the customer's name** and the fingerprint is in the report the operator confirms.
4. **Resumable import (0111 ticket 7):** a resume needs the same digest, and now the same signature (the same `keyId` and value). A file that differs in either is a different file.

## What a signature proves, and what it does not

It proves **origin and unchanged content**: this Installation's key signed exactly this header and body. It does **not** prove:

- that the content is right. A source with wrong numbers signs wrong numbers.
- that the signer is who you think. The file carries its own public key, so the check only means "signed by the holder of this key". Whether that key is the customer's Installation is a matter of the trust model below.
- anything against someone who holds the source's private key: they can sign what they like.
- anything against someone who **re-signs a copy with their own key**: they change the file, sign it with a key of their own, and the file is valid again, but it shows a **different fingerprint**. Catching that is the whole job of the fingerprint comparison.

## Trust model: who decides the fingerprint is the right one

- **(a) Show the fingerprint; the human compares it** with the one on the source Installation's export page (and on the page where the file was downloaded). Simplest, nothing to maintain, and it catches the re-signed copy as soon as a person looks. **Recommended.** The export page shows the Installation's fingerprint in big plain type before and after download and says: "Read this to the person who imports; they compare it with what they see."
- (b) The operator keeps a **list of pinned customer-Installation fingerprints**. Stronger against a swapped file for a customer who moves again, but it needs a place to keep and edit the list, and a first-time customer has no pinned entry anyway. Later, if operators ask.
- (c) **Ziffr Cloud signs with a published key**, for moves from hosted Ziffr to a self-hosted one: then the fingerprint can be published (docs site, and `/.well-known` of ziffr.net), and the self-hosted import can check it. For the other direction (self-hosted to hosted) there is nothing to publish. Open question 2.

Whatever the trust model, the signature never replaces the operator's check of the customer (Plan, paid, who they are).

## Where the private key lives

- **One signing key per Installation**, made on first use (the first export) or by a one-time command `ziffr keys:create-signing` for people who want it before. Stored in Installation Settings **wrapped by `ZIFFR_SECRETS_KEY`** with `sealSecret` and a context of its own, like the other Installation secrets (ADR 0012's derived keys, never shared with the Workspace Keys). It is never in a file, never in a log, never on a page, never in an Audit Log entry, never in a Workspace Export.
- **Backups:** it is in the database, so it is in every database backup and is useless without `ZIFFR_SECRETS_KEY` (which the guide already says to back up apart from the database). The Installation Settings page shows the fingerprint and the date it was made, never the key. The self-hosting guide says: keep it with the other secrets.
- **Loss:** lose the key and the Installation cannot sign any more (a restore without it, or a lost `ZIFFR_SECRETS_KEY`, loses all Workspaces' data anyway). It makes a **new** key with a **new fingerprint**; **files already made stay valid**, because they carry the public key. Nothing is revoked, since a file is a one-time copy.
- **Rotation** (by an Installation Admin, with a fresh sign-in, and written to the Audit Log): a new key, a new fingerprint; the old key is kept only to show that files carrying its fingerprint were once valid, never to sign. An operator is told by the export page ("This Installation's fingerprint changed on <date>") and, for hosted Ziffr, by a line in the operator's handover notes. There is no automatic notice to anyone else.

## Old files and unsigned files

- Files from before this addendum have `protection: none`, a digest and **no signature**. `protection` stays `none`; it only says "not encrypted". A file with no `signature` is "unsigned".
- **Self-hosted import:** accepts an unsigned file with a plain warning ("Nobody vouches for who made this file or whether it was changed"), as today.
- **Hosted operator import: refuse unsigned files for Organisation moves**, and accept them for a single Workspace file only after the operator ticks "I know where this file came from". Proposal; open question 1.

## Later: the optional passphrase

Spec 0111 keeps the `protection` slot. A passphrase later (standard authenticated encryption with a memory-hard key derivation) sits in the same slot and gives integrity too; the signature stays: it says who made the file, which encryption does not. The signed text then covers the `protection` parameters, so they cannot be downgraded.

## Audit Log and threat model

- **Audit Log, both sides:** the exporting side's entry (0111) adds the signer fingerprint; the importing side (including the operator's and the customer's, and the mail to both) adds the fingerprint it saw and the result (signed, unsigned, refused). Never content, never the key or signature value.
- **Threat model entries:** *a forged file* (edited, then digest recomputed): refused by the signature; *a re-signed copy*: shows another fingerprint, caught only by comparing (so the recommendation is to compare); *replay of an old signed file*: it is a real file, so it imports as what it was on its day. It cannot reach an existing Workspace (an import never merges) and an operator import is confirmed against the report and logged, so the damage is a stale copy loaded as a new Workspace. We propose an **age warning** on the report from 30 days after `exportedAt` ("This file is 41 days old; values since then are not in it"), no refusal. *Key theft:* the same as a theft of `ZIFFR_SECRETS_KEY`, and the owner of such an Installation has lost much more.

## Tests to write

Round trip (export, verify, import, same fingerprint everywhere); **any single changed byte** in the header or body (a loop over a small file, every position) is refused, as is a changed header with a recomputed digest; the wrong key (valid signature with another public key shown as a different fingerprint, and a mismatch between `publicKey` and `keyId`); a truncated file; an unsigned file (warning on self-hosted, refusal where the rule says); an unknown `algorithm` and a malformed key refused in words; key rotation (old file still verifies, new file shows the new fingerprint); resume with a changed signature; a manifest listing a file the set does not hold. Database tests for the key storage (made once, never returned by any page or log).

## Tickets (small; **all of them touch trust, so each gets an Opus review**)

| # | Ticket | After | Agent time |
| --- | --- | --- | --- |
| 1 | Core: sign and verify (pure functions, fixed signed text, header field, order protection, digest, signature before records), tests above except storage | 0111 ticket 2 | 3 hours |
| 2 | Key storage: make, wrap, never return; fingerprint on the export page and Installation Settings; rotation; Audit Log entry | 1 | 3 hours |
| 3 | Import page and the operator import: the three lines, fingerprint by the customer's name, unsigned rule, both Audit Logs and mails | 1, 2, 0111 ticket 8 | 3 hours |
| 4 | Docs and guide: reference page, self-hosting (back up the key), threat model, user guide | 3 | 1 hour |

## Not in scope

A certificate authority or any chain of trust; a list of pinned customer fingerprints (option b, later); revoking a key (a file is a one-time copy); proving the numbers are right; encryption (0111's `protection` slot); signing Showcase Files or Packs (their own specs); a signature on anything but the move files.

## Open questions only the owner can decide

1. **Unsigned files into hosted Ziffr.** Recommend: refuse unsigned for an Organisation move; for one Workspace allow only with the operator's tick "I know where this file came from". Alternative: refuse every unsigned file, which means a self-hosted customer on an old version must upgrade first.
2. **Trust model.** Recommend (a), fingerprint shown and compared by a person, now; (b) pinned list and (c) a published Ziffr Cloud fingerprint only when asked for.
3. **Age warning on old files.** Recommend a plain warning from 30 days, no refusal. Alternative: none, or a hard refusal after 90 days.
4. **When the key is made.** Recommend on first export, so nobody has to run anything. Alternative: at first start, so the fingerprint is on the Installation Settings page from the beginning and can be written down before the first move.
5. **Self-hosted import with a mismatch on the fingerprint the person typed.** Recommend an optional field "fingerprint of the source" on the import page: if filled and different, the import is refused. Alternative: leave it out; the person compares by eye.
