// One chat request, start to finish (spec 0099): every cheap check first, then the answer cache, then the model, then the usage
// log. Returns plain data for the HTTP layer; it holds no HTTP itself.
import type { DatabaseSync } from "node:sqlite";
import { answer, handoff, type ModelClient } from "./agent.ts";
import { cacheGet } from "./cache.ts";
import type { Config } from "./config.ts";
import { filterMessage, parseConversation } from "./guard.ts";
import { dailyCapReached, ipRequestAllowed, killSwitchOn, recordAlert, recordUsage, sessionState } from "./limits.ts";
import { isAllowed } from "./corpus.ts";
import type { Consent } from "./consent.ts";
import type { MxResolver } from "./email-check.ts";
import { searchDocs } from "./search.ts";
import type { Cta, Video } from "./ctas.ts";
import { looksNonEnglish } from "./language.ts";
import { sourceLinks, type SourceLink } from "./docs-site.ts";
import { PRICING_URL } from "./plans-page.ts";

/** True when an answer quotes a price or talks about plans: those figures come from the plans block, whose source is the pricing page. */
export const usesPlans = (text: string): boolean => /[€$£]\s?\d|\d\s?(€|eur\b|usd\b)|\b(per|a|\/)\s?(month|year)\b|\bpricing\b|\bplans?\b/i.test(text);

/** The one source for a plans answer, fixed here: never taken from the model or from a docs search. */
const PRICING_SOURCE: SourceLink = { title: "Pricing", url: PRICING_URL };

/** Everything the chat handler needs, built once at start. */
export interface ChatContext {
  cfg: Config; db: DatabaseSync; index: DatabaseSync; client: ModelClient; digest: string; hash: string; env: Record<string, string | undefined>;
  /** Page title per docs path (from the chunks), for source links; a missing one falls back to the file name. */
  titles?: ReadonlyMap<string, string>;
  /** Videos the agent may offer; none when missing. */
  videos?: readonly Video[];
  /** The note for visitors who write another language (see language.ts); none when missing. */
  languageNote?: string;
  /** DNS resolver for the lead form's mail-domain check; tests pass a stub (default: the system resolver). */
  resolver?: MxResolver;
  /** The consent sentence; tests may replace it (default: content/consent.json). */
  consent?: Consent;
}

/** The reply to the widget. `refused` is true when no model was called. `sources` are links on docs.ziffr.net (never repo paths);
 * `sourcePaths` are the allow-listed repo paths behind them, for the test pack only and never sent to a browser. */
export interface ChatReply { status: number; text: string; sources: SourceLink[]; sourcePaths: string[]; refused: boolean; reason?: string; cached?: boolean; costUsd: number; ctas: Cta[] }

/** Replaces anything that looks like an email address with a marker. */
export const redactEmails = (s: string): string => s.replace(/[^\s@<>()",;:]+@[^\s@<>()",;:]+\.[^\s@<>()",;:]+/g, "[email removed]");

const refuse = (status: number, reason: string, text: string): ChatReply => ({ status, text, sources: [], sourcePaths: [], refused: true, reason, costUsd: 0, ctas: [] });

/** Handles one message of a verified session. `ipGroup` and `ipHash` come from the caller (the address is never stored). */
export async function handleChat(cx: ChatContext, who: { session: string; ipGroup: string; ipHash: string }, body: unknown, nowMs = Date.now()): Promise<ChatReply> {
  const hand = (why: string): string => handoff(cx.cfg.bookingUrl, why);
  if (killSwitchOn(cx.env, cx.cfg.killFile)) { recordAlert(cx.db, "kill_switch", nowMs); return refuse(503, "kill_switch", hand("The chat is paused.")); }
  if (!ipRequestAllowed(cx.db, who.ipGroup, nowMs)) return refuse(429, "ip_rate", "Too many messages. Please wait a minute.");
  const state = sessionState(cx.db, who.session);
  if (!state) return refuse(401, "unknown_session", "Please reload the page.");
  const conv = parseConversation(body);
  if (!conv.ok) return refuse(400, conv.reason, conv.reason === "too_many_turns" ? hand("This chat has reached its length limit.") : "That message could not be read.");
  // Every user turn passes the filter, so the model sees exactly the text the cache key is made from (no invisible characters).
  for (const t of conv.turns) {
    const bad = t.role === "user" ? filterMessage(t.content) : null;
    if (bad) return refuse(400, bad, "Please ask a short question about Ziffr.");
  }
  // An address typed into the chat is never stored, logged or sent to the model: the form is the only way to leave one.
  const turns = conv.turns.map((t) => (t.role === "user" ? { ...t, content: redactEmails(t.content) } : t));
  const last = turns[turns.length - 1].content;
  if (dailyCapReached(cx.db, cx.cfg.dailyCapUsd, nowMs)) { recordAlert(cx.db, "daily_cap", nowMs); return refuse(503, "daily_cap", hand("The chat is resting for today.")); }
  if (state.tokens >= cx.cfg.sessionTokenCap) return refuse(429, "session_cap", hand("This chat has reached its length limit."));

  // The server counts the turns itself: the history the browser sends can carry made-up assistant turns, so it never decides how far along a chat is.
  // Counted here, for every accepted message (a cached answer too), after the cheap refusals above.
  const serverTurn = state.turns + 1;
  cx.db.prepare("UPDATE sessions SET turns = turns + 1 WHERE id = ?").run(who.session);
  if (turns.length === 1) {
    const hit = cacheGet(cx.db, last, cx.hash);
    if (hit) return { status: 200, text: hit, sources: [], sourcePaths: [], refused: false, cached: true, costUsd: 0, ctas: [] };
  }
  const row = cx.db.prepare("SELECT stay_offered, non_english FROM sessions WHERE id = ?").get(who.session) as { stay_offered: number; non_english: number };
  // Known non-English: an earlier turn said so, or a user turn here is mostly non-Latin script. The model's flag is added after the call.
  const nonEnglish = !!row.non_english || turns.some((t) => t.role === "user" && looksNonEnglish(t.content));
  const stayAllowed = serverTurn > 1 && !row.stay_offered && !nonEnglish;
  const res = await answer({
    client: cx.client, digest: cx.digest, search: (q) => searchDocs(cx.index, q), sessionTokens: state.tokens, sessionTokenCap: cx.cfg.sessionTokenCap, bookingUrl: cx.cfg.bookingUrl, videos: cx.videos,
    stayInTouchAllowed: stayAllowed, consent: cx.consent, languageNote: cx.languageNote, nonEnglish,
  }, turns);
  if (nonEnglish || res.nonEnglish) cx.db.prepare("UPDATE sessions SET non_english = 1 WHERE id = ?").run(who.session);
  if (res.ctas.some((c) => c.kind === "stay_in_touch")) cx.db.prepare("UPDATE sessions SET stay_offered = 1 WHERE id = ?").run(who.session);
  const alerts = recordUsage(cx.db, { session: who.session, ipHash: who.ipHash, inputTokens: res.inputTokens, outputTokens: res.outputTokens, cacheRead: res.cacheRead, cacheWrite: res.cacheWrite, costUsd: res.costUsd, turn: serverTurn, cut: res.cut }, cx.cfg.dailyCapUsd, nowMs);
  for (const a of alerts) console.warn(`Sales Agent: ${a}% of the daily spend cap reached.`);
  // Live answers are never cached (the cache is filled offline from known questions); an unanswered question goes to the list for the docs.
  if (res.cut === "loop_limit" || /do not have (the|an) (price|answer)/i.test(res.text)) cx.db.prepare("INSERT INTO unanswered (ts, question) VALUES (?,?)").run(nowMs, last.slice(0, 500));
  return { status: 200, text: res.text, sources: usesPlans(res.text) ? [PRICING_SOURCE] : sourceLinks(res.sources, cx.titles), sourcePaths: res.sources.filter(isAllowed), refused: false, reason: res.cut ?? undefined, costUsd: res.costUsd, ctas: res.cut ? [] : res.ctas };
}
