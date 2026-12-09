// Calls to action of the Sales Agent (spec 0099, "Next steps"): the model may only pick a kind from a fixed set (a strict tool);
// every label and URL is made here on the server from that kind, so a URL the model writes in its text is never turned into a button.
import { readFileSync } from "node:fs";
import { currentConsent, type Consent } from "./consent.ts";

/** One video the agent may offer; `youtubeId` is the 11-character YouTube id, never sent to the model. */
export interface Video { id: string; title: string; topic: string; youtubeId: string; durationSeconds?: number }

/** A next step as the widget receives it. For a video, `url` is the YouTube watch link and `videoId` our own id. "stay_in_touch" has no `url`:
 * the widget opens its consent form and shows `consent` (the server's current sentence and id), never a sentence of its own. */
export interface Cta { kind: CtaKind; label: string; url?: string; videoId?: string; title?: string; length?: string; consent?: Consent }

/** The kinds the model can choose from. */
export type CtaKind = "book_call" | "trial" | "demo" | "video" | "stay_in_touch";

/** The most next steps one answer carries. */
export const MAX_CTAS = 2;
/** Fixed targets; the booking link comes from the environment, videos from the video list. */
export const TRIAL_URL = "https://app.ziffr.net";
/** The public demo. */
export const DEMO_URL = "https://demo.ziffr.net";

/** A film's length in plain words: "20 sec", "1 min 10 sec", "1 min"; from 120 seconds whole minutes ("2 min"). */
export function formatDuration(seconds: number): string {
  const s = Math.round(seconds);
  if (s >= 120) return `${Math.round(s / 60)} min`;
  if (s >= 60) return s % 60 === 0 ? "1 min" : `1 min ${s % 60} sec`;
  return `${s} sec`;
}

/** The longest film the model may call short or quick, in seconds. */
export const SHORT_VIDEO_MAX_SECONDS = 90;

/** Reads the video list: a JSON array, with whole-line `//` comments allowed. A missing, broken or wrongly shaped file gives no videos. */
export function loadVideos(path: string): Video[] {
  let raw: unknown;
  try { raw = JSON.parse(readFileSync(path, "utf8").split("\n").filter((l) => !/^\s*\/\//.test(l)).join("\n")); } catch { return []; }
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: Video[] = [];
  for (const v of raw as Array<Record<string, unknown>>) {
    const ok = v && typeof v.id === "string" && /^[\w-]{1,40}$/.test(v.id) && typeof v.title === "string" && v.title.length > 0 && v.title.length <= 120
      && typeof v.topic === "string" && v.topic.length <= 200 && typeof v.youtubeId === "string" && /^[\w-]{11}$/.test(v.youtubeId)
      && (v.durationSeconds === undefined || (Number.isInteger(v.durationSeconds) && (v.durationSeconds as number) > 0 && (v.durationSeconds as number) <= 7200));
    if (!ok || seen.has(v.id as string)) continue;
    seen.add(v.id as string);
    out.push({ id: v.id as string, title: v.title as string, topic: v.topic as string, youtubeId: v.youtubeId as string, ...(typeof v.durationSeconds === "number" ? { durationSeconds: v.durationSeconds } : {}) });
  }
  return out;
}

/** Which kinds can be offered right now: no booking link, no book_call; no videos, no video. */
export function availableKinds(bookingUrl: string | undefined, videos: readonly Video[]): CtaKind[] {
  const kinds: CtaKind[] = ["trial", "demo"];
  if (bookingUrl) kinds.unshift("book_call");
  if (videos.length) kinds.push("video");
  // Always in the tool (a changing tool list would break the prompt cache); once per session and not on the first turn is enforced in code.
  kinds.push("stay_in_touch");
  return kinds;
}

/** The strict tool definition for the kinds and videos available. */
export function ctaTool(kinds: readonly CtaKind[], videos: readonly Video[]): { name: string; description: string; strict: true; input_schema: Record<string, unknown> } {
  const props: Record<string, unknown> = { kind: { type: "string", enum: [...kinds] } };
  props.visitor_wrote_non_english = { type: "boolean", description: "Set true on every call when the visitor's latest message was not written in English." };
  if (videos.length) props.video_id = { type: "string", enum: videos.map((v) => v.id), description: "Only with kind video." };
  return {
    name: "suggest_next_step", strict: true,
    description: "Show the visitor a button for a next step. Call it only when the visitor shows buying, trying or learning intent (kind stay_in_touch: see the rules). The button is made for you; do not mention it or write any link.",
    input_schema: { type: "object", properties: props, required: ["kind"], additionalProperties: false },
  };
}

/** Turns the model's tool input into a next step, or null when it is not one of the allowed choices. */
export function resolveCta(input: unknown, kinds: readonly CtaKind[], bookingUrl: string | undefined, videos: readonly Video[], consent: Consent = currentConsent()): Cta | null {
  const i = (input ?? {}) as Record<string, unknown>;
  if (typeof i.kind !== "string" || !(kinds as readonly string[]).includes(i.kind)) return null;
  switch (i.kind as CtaKind) {
    case "book_call": return bookingUrl ? { kind: "book_call", label: "Book a call", url: bookingUrl } : null;
    case "trial": return { kind: "trial", label: "Start a 14-day trial", url: TRIAL_URL };
    case "demo": return { kind: "demo", label: "Try the demo", url: DEMO_URL };
    case "stay_in_touch": return { kind: "stay_in_touch", label: "Stay in touch", consent };
    case "video": {
      const v = typeof i.video_id === "string" ? videos.find((x) => x.id === i.video_id) : undefined;
      if (!v) return null;
      // The length comes from the data, never from the model: the label is where the visitor learns how long a film is.
      const length = v.durationSeconds ? formatDuration(v.durationSeconds) : undefined;
      return { kind: "video", label: `Watch: ${v.title}${length ? ` (${length})` : ""}`, url: `https://www.youtube.com/watch?v=${v.youtubeId}`, videoId: v.id, title: v.title, ...(length ? { length } : {}) };
    }
  }
  return null;
}
