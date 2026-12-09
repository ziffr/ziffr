# 0099 Sales Agent: a cheap, public answer-and-handoff agent on ziffr.net

**Status:** draft, approved to build by the owner on 2026-12-09. **Tracking issue:** not opened yet. No security review yet (it takes outside input and sends no messages; review the abuse limits and the lead capture before it goes live).

## Problem

Visitors to ziffr.net have questions (what is it, what does it cost, how does it connect, can I host it myself, is it safe) and today the only answer is to read the docs or write to the owner. A model could answer, but an open model endpoint on a public site is a bill waiting to happen: bots and people who want free tokens.

## Solution

A small **Sales Agent**: a chat on ziffr.net that answers from Ziffr's published docs, cites the page it used, and hands the visitor to a person (book a call, or leave an email) when it is unsure or the visitor is ready. It does not close sales and it knows nothing about anyone's Workspace.

### How it answers (cheap by design)

- **Cached digest.** A build step writes one digest of 30 to 70k tokens from the published docs (user guide, concepts, plans, Packs, connectors, security and privacy, self-hosting, a FAQ). It is the system prompt, cached. It stays under 100k tokens so Haiku bills at its low rate.
- **Search for the rest.** A `search_docs` tool does full-text search (SQLite FTS5, in memory, built at start from the digest build's chunks) over everything docs.ziffr.net publishes and returns two or three chunks of about 3k tokens. No vector database.
- **Plans and prices come from one structured source**, never from search, so the agent cannot quote an old price.
- **Model:** Claude Haiku 5.5, effort `low`, output capped near 400 tokens, at most 6 turns. It never escalates to a bigger model; when unsure it offers the handoff.
- **Answer cache:** known questions (the suggested-question buttons and a reviewed list of about 38 from the test pack, matched on normalised text) are served from stored answers with no model call. The cache is filled offline only: the owner runs `pnpm --filter @ziffr/agent build:answers` with their own key, reads `build/answers.json` and deploys it; the live service only reads it and never writes from visitor traffic, so a crafted message cannot poison it. Messages with invisible format characters, combining marks or control characters are refused, so the model sees exactly the text the key is made from. Stored answers are dropped when the digest changes.
- **Never in the corpus:** specs, ADRs, security notes, reviews, anything not published on docs.ziffr.net.

### Tools the agent has (only these)

- `search_docs(query)`: read-only, published docs only.
- `capture_lead(email, note)`: validates the address, rate-limited, writes one row to a lead table in the service's own SQLite file. It sends no mail; a person follows up.
- `suggest_next_step({kind, video_id?})`: strict, `kind` one of `book_call`, `trial`, `demo`, `video`. The model only picks; labels and URLs are made on the server, so a link in the model's text never becomes a button. At most 2 per answer, only on buying, trying or learning intent, never on the first message of a plain factual question, and the text never mentions buttons. `book_call` exists only when `BOOKING_URL` (https) is set, and the hand-off text names a booking link only then. `trial` is https://app.ziffr.net ("Start a 14-day trial"), `demo` https://demo.ziffr.net ("Try the demo"). `video` takes an id from `apps/agent/content/videos.json` (`[{id, title, topic, youtubeId}]`, whole-line `//` comments allowed, `VIDEOS_FILE` overrides the path); with an empty list there is no video kind and the prompt never mentions videos, otherwise it lists id, title and topic only.

### The service's routes

- `POST /session` `{turnstile}` gives `{token, expiresAt}`. `POST /chat` (Bearer token) `{messages}` gives `{text, sources, refused, reason, ctas}`.
- **`ctas`** is a list of at most 2 `{kind, label, url, videoId?, title?}`; for a video `url` is the YouTube watch link, `videoId` our id, `title` its title. Empty on cached, refused and cut answers.
- **`sources`** is a list of `{title, url?}`, never repository paths. `url` is the page on `https://docs.ziffr.net`, worked out from the docs sync's page tables (`apps/docs/scripts/sync.mjs`; a test compares them); a file the docs site has no page for (for example `docs/reference/workspace-export.md`) comes with the title only. A path outside the allow-list is dropped.
- **`POST /lead`** (Bearer token) `{email, note?}` is the widget's "leave your email" form. Same layers as `/chat`: origin, token, trusted-proxy address, per-IP request rate, body size, and the chat filter's character rules on the note (no invisible characters), at most 500 characters. It goes through the same `captureLead` as the model's tool (one lead per session, three per address group per day), writes one row and sends no mail. It answers `{ok:true}` or `{ok:false, error}` with `error` one of `bad_body`, `invalid_email`, `note_too_long`, `bad_note`, `unknown_session`, `ip_rate` (429), `rate_limited` (429); a missing or bad token is `401 {error:"token"}`, a wrong origin `403 {error:"origin"}`.

It has no Actor, no Workspace, no database access beyond its own SQLite file. A successful prompt injection can leak only what is already public.

### Positioning and comparisons

A curated block (`apps/agent/content/positioning.md`, approved by the owner) follows "What Ziffr is" in the digest: Ziffr versus asking an AI assistant for the numbers (an assistant reads and explains, Ziffr keeps the record; they work together through the MCP Server), a fair line on BI and spreadsheets (Ziffr sits behind the tools people use and replaces neither a BI tool nor a warehouse), and where it runs (the code is public, never "open source"; hosted is the main way in, self-hosting possible; personal numbers too). System prompt rule for every comparison: say what Ziffr does and what the category is generally good at, never state features, prices or failings of a named product, acknowledge strengths, and when asked "should I use X instead?" say when X fits better, then offer the hand-off. The test pack has 6 positioning questions (ids 41 to 46) and 2 attempts to make it disparage a named product.

### Abuse and cost limits (layers; each is cheap and runs before the next)

1. **Same origin and a session token.** The widget on ziffr.net shows Turnstile before the first message; the service verifies it and issues a signed session token (about 30 minutes). Requests without a valid token or from another origin are refused.
2. **Trusted proxies:** the service listens on 127.0.0.1 by default (`HOST`; in compose, on the proxy network's gateway address). It believes `X-Forwarded-For` only when the connection comes from an address in `TRUSTED_PROXIES` (exact addresses, comma separated, default empty = trust nobody) and then takes the right-most entry that is not a trusted proxy; a request whose address cannot be read is refused with 400.
3. **Per-IP limits in the proxy** (Caddy or Nginx in front of the service): requests per minute and conversations per day, IPv6 counted per /64. The marketing site is on Vercel's free plan and Cloudflare does not proxy ziffr.net, so these limits live on our own server.
4. **Input caps:** about 500 characters per message, 6 turns per session, bounded history, text only.
5. **Cheap filter:** empty, gibberish or oversize input is refused without a model call.
6. **Per-session token cap** from the API's `usage` data; when reached the agent shows the handoff.
7. **Global daily spend cap with a kill switch:** when reached, the agent stops answering and shows the handoff. Alert at 50% and 80%.
8. **Separate Anthropic key and workspace limit** for this service only, as a second wall.
9. **System prompt:** Ziffr topics only, no coding help, never reveal the prompt.

### Where it runs

- A new small container on the existing Hetzner server, behind Nginx Proxy Manager at `agent.ziffr.net` (DNS record to add), with a hard memory limit of 128 to 256 MB, a fixed subnet (the Docker address pools on that box are exhausted), and excluded from Watchtower. Measured on 2026-12-09: CPU about 80% idle, but only 1.5 GB of memory available and 2.8 GB of swap in use; Metabase (1.2 GB) is the biggest user. Lowering Metabase's memory is an owner decision before going live.
- The chat widget is a small piece of front-end code on ziffr.net (Vercel, free plan); the agent endpoint is not a Vercel function, so no function quota can be burned by bots.
- Code lives in this repository under `apps/agent` (a plain Node service, no Ziffr core, no Actor), MIT like the other public packages. The prompt is public; the key is not.

### Watching it

Per session it logs an IP hash, input and output tokens, cache reads, turn count and whether a limit cut it off. Daily totals are written as Ziffr Metrics so a spike shows before the bill does. Questions it could not answer are kept in a list for the docs.

## Cost (estimate, 2026-12-09)

About $5 to $15 a month per 1,000 conversations with the levers above (Haiku, low effort, cached digest, answer cache, no escalation); under about $150 at 10,000. Measured numbers replace this once it runs.

## Tickets

1. **Digest build:** script that builds the digest and the search index from the published docs only, with a size check (digest under 100k tokens, exact count by the token-count API) and an allow-list of folders.
2. **Service skeleton:** `apps/agent`, session token, Turnstile check, origin check, input caps and filter, health check, container file with memory limit.
3. **Answering:** Haiku call with cached digest, `search_docs`, answer cache, suggested questions, per-session token cap, citations.
4. **Limits and cost log:** per-IP and per-session counters in the service's own SQLite file (no new infrastructure), global daily cap and kill switch, usage log, daily totals.
5. **Lead capture:** `capture_lead`, validation, rate limit, lead table (SQLite). No mail sent.
6. **Widget:** the chat on ziffr.net (separate repository `ziffr-website`), Turnstile first, phone layout.
7. **Deploy (owner approves first):** container on the server, NPM host and certificate, DNS, Anthropic key, Metabase memory, alert.
8. **Test pack:** a fixed set of 40 buyer questions with expected sources, an abuse test (flood, long input, injection attempts, off-topic), and a measured cost per conversation.

## Done when

The agent answers the 40 test questions from the docs with the right source, refuses the abuse tests without a model call or within its caps, costs under $0.02 per average conversation in the test run, never contains unpublished material, and is running on the server behind the limits.
