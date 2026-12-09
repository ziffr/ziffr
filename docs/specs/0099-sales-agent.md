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
- No tool takes or stores an email. The model never asks for one in chat and cannot store one; chat addresses are replaced by "[email removed]" before the model, the answer cache, the unanswered list and the logs. The only way an address reaches the service is the widget form (`POST /lead`), offered by the model with the `stay_in_touch` next step (below).
- `suggest_next_step({kind, video_id?})`: strict, `kind` one of `book_call`, `trial`, `demo`, `video`. The model only picks; labels and URLs are made on the server, so a link in the model's text never becomes a button. At most 2 per answer, only on buying, trying or learning intent, never on the first message of a plain factual question, and the text never mentions buttons. `book_call` exists only when `BOOKING_URL` (https) is set, and the hand-off text names a booking link only then. `trial` is https://app.ziffr.net ("Start a 14-day trial"), `demo` https://demo.ziffr.net ("Try the demo"). `video` takes an id from `apps/agent/content/videos.json` (`[{id, title, topic, youtubeId}]`, whole-line `//` comments allowed, `VIDEOS_FILE` overrides the path); with an empty list there is no video kind and the prompt never mentions videos, otherwise it lists id, title and topic only.

### English only for launch (owner decision 2026-12-09)

The agent always answers in English. When a visitor writes another language, the first reply answers briefly in English and ends with one friendly sentence ("I can only chat in English for now. More languages are coming in the next couple of days."), kept in `apps/agent/content/language-note.md` so it can be changed or removed without code (whole-line `//` comments, restart to pick it up). It is never said to visitors writing English. The "stay in touch" consent sentence exists only in English, so it is never offered to a visitor who wrote another language. Enforced in code: `suggest_next_step` has an optional boolean `visitor_wrote_non_english` the model must set; when true, or when more than 30% of a visitor's letters are outside Basic Latin and Latin-1 (Japanese, Cyrillic, Arabic, ...), the session is marked `non_english` and `stay_in_touch` is dropped for the rest of the session. **Prompt only:** answering in English, adding the note once and only on the first reply, and detecting German, French or Spanish (the script check cannot see them; only the model's flag does). The answer cache and the suggested questions stay English. The test pack has four non-English questions (`pnpm eval lang`).

### On/off switch (owner decision 2026-12-09)

A file `OFF` (env `SWITCH_FILE`, default next to the database, so `/data/OFF`) is the switch, checked on every request with nothing cached: when present, `POST /session`, `/chat` and `/lead` answer `503 {enabled:false}` before any address work, Turnstile call, database write or model call. `GET /status` answers `{enabled:true|false}` (no token, CORS for the allowed origins only, `cache-control: no-store`, 120 a minute per address, its own counter). `scripts/agent-switch.sh on|off|status` flips it (inside the container with `docker compose exec`, or on the host against the volume). The daily lead digest is a separate container and keeps running. When off, the website's chat button is **hidden**: the widget asks `/status` once per page view when the page is idle (3 s timeout) and renders the button only on `enabled:true`; on an error, a timeout, a non-200 or `enabled:false` it is never shown. **That one request is the only early one**: no Turnstile script and nothing else is loaded before the visitor opens the panel. If the service is switched off while the panel is open, the next send shows "The chat is not available right now" and the button stays hidden after the panel is closed. When the daily spend cap trips mid-conversation the existing friendly hand-off is kept (that is not "off").

### The service's routes

- `POST /session` `{turnstile}` gives `{token, expiresAt}`. `POST /chat` (Bearer token) `{messages}` gives `{text, sources, refused, reason, ctas}`.
- **`ctas`** is a list of at most 2 `{kind, label, url, videoId?, title?}`; for a video `url` is the YouTube watch link, `videoId` our id, `title` its title. Empty on cached, refused and cut answers.
- **`sources`** is a list of `{title, url?}`, never repository paths. `url` is the page on `https://docs.ziffr.net`, worked out from the docs sync's page tables (`apps/docs/scripts/sync.mjs`; a test compares them); a file the docs site has no page for (for example `docs/reference/workspace-export.md`) comes with the title only. A path outside the allow-list is dropped.
- **`POST /lead`** (Bearer token) `{email, note?, purpose?, consent?, consentTextId?}`. `purpose` is `"followup"` (default; the "leave your email" form, optional note up to 500 characters) or `"stay_in_touch"` (needs `consent: true` and `consentTextId` equal to the current id in `content/consent.json`; the note is dropped). Same layers as `/chat`: origin, token, trusted-proxy address, per-IP request rate, body size. Then the address check (`src/email-check.ts`, ported read-only from Trusted Codes): format (a plus is fine), disposable domains (committed list `content/disposable-domains.txt`, made once by `pnpm --filter @ziffr/agent build:disposable`, no runtime fetch; parent-domain matching and free-hosting domains), suspicious dots, gibberish and name-plus-digits shapes, Apple relay exempt; then a mail-domain check: names without a dot, IP literals and internal or reserved suffixes (`.internal`, `.local`, `.lan`, `.corp`, `.home.arpa`, `.svc`, `.cluster.local`, `.ts.net`, `localhost`, ...) are refused before any lookup; the rest is looked up through a dedicated resolver that asks public servers only (`1.1.1.1`, `8.8.8.8`, override with `DNS_SERVERS`), never the container's own: MX, else A/AAAA, 2 s; NXDOMAIN or no records refuses, a timeout or error accepts with `mx_checked=0`. The reason (rule and domain, never the address) is only logged. Lookups per visitor are bounded by the existing per-address-group request limit that runs before the check on every `/lead` call. Each address is classed `business` or `free_mail` (Gmail is accepted). One lead per session and purpose, three per address group per day. A row keeps id, purpose, address, class, mx_checked and language; a `stay_in_touch` row also keeps the consent id, the exact sentence shown and the time, plus the salted address hash and the session id. The service sends no mail. It answers `{ok:true}` or `{ok:false, error}` with `error` one of `bad_body`, `invalid_email` (one generic answer, same body and status, for a bad format, a disposable or suspicious address, an internal or reserved name, and a domain with no mail, so a visitor cannot probe what exists inside our network), `consent_required` (400), `consent_outdated` (409, body carries the current `consent {id,text,privacyUrl}`), `note_too_long`, `bad_note`, `unknown_session`, `ip_rate` (429), `rate_limited` (429); a missing or bad token is `401 {error:"token"}`, a wrong origin `403 {error:"origin"}`.
- **Next step `stay_in_touch`** in the strict `suggest_next_step` tool: label "Stay in touch", no URL, carries `consent {id, text, privacyUrl}`. Enforced in code, not by the prompt: never on the first turn, at most once per session, never together with another next step, and it counts toward the two-step cap. The tool list and prompt do not change (the prompt cache stays warm). The widget shows a card with an email field, an unticked checkbox with the sentence from the response, and a Submit that stays disabled until it is ticked.
- **Video steps** carry the real film length (`durationSeconds`, read from the YouTube watch page by `pnpm --filter @ziffr/agent videos:refresh`, also a soft step of the digest build). The label is "Watch: <title> (<length>)" with the length as "20 sec", "1 min 10 sec", "2 min". The model states no length and may call a film short only when it is 90 seconds or less; the prompt line is generated from the data.
- **Admin scripts:** `pnpm --filter @ziffr/agent leads:export [--all]` prints CSV (consented `stay_in_touch` rows by default); `leads:forget <email>` deletes every row of an address and prints the count. See `apps/agent/README.md`.

It has no Actor, no Workspace, no database access beyond its own SQLite file. A successful prompt injection can leak only what is already public.

### Positioning and comparisons

A curated block (`apps/agent/content/positioning.md`, approved by the owner) follows "What Ziffr is" in the digest: Ziffr versus asking an AI assistant for the numbers (an assistant reads and explains, Ziffr keeps the record; they work together through the MCP Server), a fair line on BI and spreadsheets (Ziffr sits behind the tools people use and replaces neither a BI tool nor a warehouse), and where it runs (the code is public, never "open source"; hosted is the main way in, self-hosting possible; personal numbers too). System prompt rule for every comparison: say what Ziffr does and what the category is generally good at, never state features, prices or failings of a named product, acknowledge strengths, and when asked "should I use X instead?" say when X fits better, then offer the hand-off. The test pack has 6 positioning questions (ids 41 to 46) and 2 attempts to make it disparage a named product.

### Abuse and cost limits (layers; each is cheap and runs before the next)

1. **Same origin and a session token.** The widget on ziffr.net shows Turnstile before the first message; the service verifies it and issues a signed session token (about 30 minutes). Requests without a valid token or from another origin are refused.
2. **Trusted proxies:** the service listens on 127.0.0.1 by default (`HOST`; in compose, `0.0.0.0` inside the container with NO published port, on the private network `agent-proxy` with the fixed subnet `10.205.0.0/24`, whose only other member is the Nginx Proxy Manager container at `10.205.0.2`; the service refuses to start when `HOST` is not loopback and `TRUSTED_PROXIES` is empty). It believes `X-Forwarded-For` only when the connection comes from an address in `TRUSTED_PROXIES` (exact addresses, comma separated, default empty = trust nobody) and then takes the right-most entry that is not a trusted proxy; a request whose address cannot be read is refused with 400.
3. **Per-IP limits in the proxy** (Caddy or Nginx in front of the service): requests per minute and conversations per day, IPv6 counted per /64. The marketing site is on Vercel's free plan and Cloudflare does not proxy ziffr.net, so these limits live on our own server.
4. **Input caps:** about 500 characters per message, 6 turns per session, bounded history, text only.
5. **Cheap filter:** empty, gibberish or oversize input is refused without a model call.
6. **Per-session token cap** from the API's `usage` data; when reached the agent shows the handoff.
7. **Global daily spend cap with a kill switch:** when reached, the agent stops answering and shows the handoff. Alert at 50% and 80%.
8. **Separate Anthropic key and workspace limit** for this service only, as a second wall.
9. **System prompt:** Ziffr topics only, no coding help, never reveal the prompt.

### Where it runs

- A new small container on the existing Hetzner server, behind Nginx Proxy Manager at `agent.ziffr.net` (DNS record to add), with a hard memory limit of 128 to 256 MB, a read-only root file system, all capabilities dropped, no published port, a fixed subnet `10.205.0.0/24` (the Docker address pools on that box are exhausted; deploy steps in `apps/agent/README.md`), and excluded from Watchtower. Measured on 2026-12-09: CPU about 80% idle, but only 1.5 GB of memory available and 2.8 GB of swap in use; Metabase (1.2 GB) is the biggest user. Lowering Metabase's memory is an owner decision before going live.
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
5. **Lead capture:** `POST /lead` with address checks, purposes and consent, lead table (SQLite), export and forget scripts. No mail sent.
6. **Widget:** the chat on ziffr.net (separate repository `ziffr-website`), Turnstile first, phone layout.
7. **Deploy (owner approves first):** container on the server, NPM host and certificate, DNS, Anthropic key, Metabase memory, alert.
8. **Test pack:** a fixed set of 40 buyer questions with expected sources, an abuse test (flood, long input, injection attempts, off-topic), and a measured cost per conversation.

## Done when

The agent answers the 40 test questions from the docs with the right source, refuses the abuse tests without a model call or within its caps, costs under $0.02 per average conversation in the test run, never contains unpublished material, and is running on the server behind the limits.


## Consent, purposes and open points

Owner decision 2026-12-09: the agent may offer to stay in touch, with consent option (a): an unticked checkbox and a plain sentence, the consent stored with its sentence and time, and no mail sent by the service. The sentence is "Yes, Ziffr may email me about Ziffr from time to time. I can say stop at any time." (`apps/agent/content/consent.json`; the owner reported on 2026-12-09 that the lawyer is OK with the consent; re-check with the lawyer whenever the sentence changes). Changing the text means a new id; an old widget gets `consent_outdated` and the new text.

Open:

- **Booking link (decided 2026-12-09):** `BOOKING_URL=https://calendly.com/ziffr-intro/30min?utm_source=ziffr-chat` (Calendly account admin@ziffr.net, event type "Ziffr intro call", 20 minutes, Google Meet, Monday to Friday 09:00 to 17:00 Europe/Berlin). The owner could not change the event link name `30min` or the profile name (still "Ziffr"), so the link stays as it is; change `BOOKING_URL` if that changes.
- **Double opt-in mail** is a later ticket. Until then a stored consent is the box ticked on the site, not a confirmed address.
- **Instant mail (decided 2026-12-09, in addition to the daily one):** each new lead is also mailed to `AGENT_DIGEST_TO` within about 20 seconds by a separate always-on container `agent-notify` (same image, only `smtp.settings`, so the public chat service still holds no mail credentials). One plain-text mail per lead (subject `New Ziffr chat lead: <domain>`, address, business or free mail, consent with id and time, how to delete via `leads:forget`). It marks its own columns and never `notified_at`, so the daily summary still lists every lead. A failed send retries with backoff up to 15 minutes. Flood guard: at most 20 instant mails per rolling hour (`NOTIFY_MAX_PER_HOUR`), then one "more leads are waiting" mail an hour, the rest left to the daily summary. Logs never hold an address or text.
- **Notification (decided 2026-12-09):** leads land in the table and the owner gets one plain-text summary mail a day (`leads:digest`, scheduler on the server, nodemailer over SMTP; settings `ZIFFR_SMTP_URL` (the app's own), `AGENT_MAIL_FROM` @ziffr.net default hello@ziffr.net, `AGENT_DIGEST_TO`). It lists only leads not yet reported, marks them after a successful send, and sends nothing when there are none and nothing else is pending. It also reports yesterday's spend against the daily cap, and any spend alert (50%, 80%), daily-cap or kill-switch event (table `alerts`, with its time) not yet mailed; such an event alone is enough to send the mail. The service itself still sends no mail to visitors. No new mail login and no new Turnstile secret: the app's existing `turnstile.settings` is loaded by the chat service only and `smtp.settings` by a separate short-lived `agent-digest` container only (mode 600, absolute paths, `env_file`), so the public service never holds the mail login; the deploy list shrinks to the compose entries and `AGENT_DIGEST_TO`. Turnstile answers must also carry an allowed `hostname` (default ziffr.net, www.ziffr.net) and `action` `agent-chat`.
- **Privacy notice** (`https://ziffr.net/datenschutz`) needs a paragraph, proposed: "If you use the chat on our website, your messages are sent to our server and to an AI service (Anthropic) to write the answer. We keep them for [period] to improve the answers and to stop abuse. If you leave your email address and tick the box, we store it with your consent text and the time, and use it to write to you about Ziffr until you say stop. You can ask us to delete it at any time." The owner checks it legally and fills in the retention period.
- Stored leads are personal data: set a retention period, and answer deletion requests with `leads:forget`.
