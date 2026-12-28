# 0141: Ratings, comments and counts for Starter Kits

Status: accepted by the owner, 2026-12-28. Builds on [spec 0140](0140-starter-kits-browse.md). The Marketplace service and its site are built; the app screens and the sending of Signals are a later ticket.

## Decisions

- **Sorts** on the public site and in the app: "Most favourited", "Most downloaded" (shown as installs) and "Best rated", besides those of spec 0140. "Best rated" orders by `(average × ratingCount + 3 × 3) / (ratingCount + 3)`, unrated last, so that one 5-star Starter Kit Rating does not lead.
- **Starter Kit Rating**: 1 to 5 stars, one per marketplace account (the emailed link sign-in) and Starter Kit, changeable and removable. The publisher cannot rate their own. With none, the words are "No ratings yet", never empty stars.
- **Starter Kit Comment** and **Reply**: plain text of at most 2,000 characters, shown at once on the Starter Kit's page. Anyone may report one; a signed-out report passes the bot check. A moderator hides it, may restore it, and gives a reason, as for other moderation: the writer is told and may appeal. The publisher may reply, one level deep. A writer deletes their own, and its replies go with it. No address in a text becomes a link.
- **Names**: a writer shows as `@publisher-name`, or "A marketplace user". Never an email address.
- **Favourites** on the public site: signed-in accounts set a heart. The account page lists them.
- **Account deletion** removes the person's ratings, favourites, comments, replies and the replies to their comments, and takes their name off their reports. The data download includes them.
- **Limits per account and hour**: 10 comments and replies, 60 ratings, 120 favourites.
- **Installs count only real installs.** The app fetches files to preview a Starter Kit, so a download of a file never counts. Counts come from Signals only.

## Signals

`POST v1/signals`, `content-type: application/json`, at most 256 bytes:

```json
{ "kit": "handle/slug", "signal": "installed" }
```

`signal` is `installed`, `favourited` or `unfavourited`. No other field is taken. Answers: `204` counted or deliberately not counted (the sender cannot tell which), `400` not a Signal, `404` no such listed Starter Kit, `415` not JSON, `429` too many (120 an hour per network address, IPv6 by /48).

The Ziffr server sends:

- `installed` once, after an install has succeeded. Never for a preview, an update or a re-read.
- `favourited` and `unfavourited` when a person sets or removes the heart on a Starter Kit from the Marketplace.
- Nothing about a person, a Workspace or itself: no header, cookie or parameter of its own beyond the two fields.
- Fire and forget: a failure is ignored and never retried or queued with identifying data.
- Nothing at all when an admin has switched Signals off (a setting of the Installation, on by default, to be built with the app screens).

**What the Marketplace stores**: per Starter Kit two running counts (installs; favourites from servers, never below 0). Against trivial inflation it keeps, for the current day only, a salted hash of the network address together with the Starter Kit and the kind of Signal: one `installed` per network address (IPv6 by /48), Starter Kit and day counts, and favourites of one address move a count by at most 3 a day in either direction. Over all addresses, one Starter Kit's installs and favourites each move at most 50 a day (a network that switches back and forth is charged only for how far it ends from where it began); what comes after is answered `204` and not counted. The salt is new each day and the day's hashes are deleted after it. The address itself is never stored with a Signal. Several people behind one server or office therefore count once a day.

The shown `favourites` is the account Favourites plus the server count. `unfavourited` can only undo favourites counted from servers.

## The listing

Each listing of a search may carry, all optional (version and updates answers do not change):

| Field | Type | Meaning |
| --- | --- | --- |
| `installs` | integer ≥ 0 | from Signals |
| `favourites` | integer ≥ 0 | accounts and Signals |
| `ratingCount` | integer ≥ 0 | 0 means "No ratings yet" |
| `ratingAverage` | number 1 to 5 | one decimal, only with `ratingCount` > 0 |
| `commentCount` | integer ≥ 0 | shown Comments and Replies |

An older service sends none: the app then shows no counts and offers no such sorts. An older app ignores the fields. A value of a wrong shape is dropped, not refused.

## Comments

`GET v1/packs/{handle}/{slug}/comments?page=N` (N from 1, default 1; no other parameter; 600 reads an hour per network address):

```json
{
  "comments": [
    { "id": 12, "name": "@ana", "byAuthor": false, "at": "2026-12-28T09:00:00.000Z", "text": "Works well.",
      "replies": [ { "id": 14, "name": "@kit-maker", "byAuthor": true, "at": "2026-12-28T10:00:00.000Z", "text": "Thanks." } ] }
  ],
  "total": 1,
  "more": false,
  "writeAt": "https://marketplace.example/packs/handle/slug#comments"
}
```

Comments are newest first, 20 a page, each with at most 20 Replies, oldest first. `404` for a Starter Kit that is not listed. `@ziffr/pack/marketplace` has `marketplaceCommentsPath`, `MARKETPLACE_SIGNALS_PATH`, the schemas `comments` and `signalRequest` and their limits.

The app shows a Comment's text as text, links nothing in it, and links `writeAt` only when it starts with the Marketplace's own address. It offers no writing: a person writes and reports on the site.

## For the app ticket

- Show rating, installs, favourites and the newest Comments; sort and card lines as above.
- Send Signals from the server through `packages/core`, never from the browser, so that no person's address reaches the Marketplace. Add the admin switch and say in the user guide what is sent.
- Offer as "Works with" filter values only systems of known Automation Templates or systems named by at least two different publishers, as the Marketplace does; a card keeps the publisher's own text.
