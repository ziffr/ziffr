// Product analytics on hosted Ziffr (GLOSSARY: Usage is the Workspace's own counts; this is the operator's view of how
// the product is used, sent to PostHog EU from the server only). `track` does nothing unless ZIFFR_POSTHOG_KEY and
// ZIFFR_ANALYTICS_SALT are set, so a self-hosted Installation sends nothing and needs no switch. Only the events and
// property keys in EVENTS leave the system, and their values are short enums, numbers or booleans: never a name, a value,
// a note, a comment or an address. The person is a salted hash, the Workspace a group, no profile and no IP address.
import { createHash, createHmac } from "node:crypto";
import { settingsInEffectStrict } from "./settings-in-effect";

/** A property's allowed values: a list of words, or any finite number, or true/false. Anything else is dropped. */
type Allowed = readonly string[] | "number" | "boolean";

const ROLES = ["owner", "admin", "member", "guest"] as const;

/** Every event that may be sent and, for each, the property keys that may go with it. Add here, nowhere else. */
export const EVENTS = {
  workspace_created: {},
  metric_created: { how: ["app", "access_key"] },
  invitation_sent: { role: ROLES, by: ["email", "link"] },
  invitation_accepted: { role: ROLES },
  dashboard_created: {},
  snapshot_taken: { trigger: ["person", "automatic", "access_key"] },
  alert_created: {},
  access_key_created: { scopes: "number" },
  deck_exported: { format: ["pptx", "pdf"] },
  weekly_active_workspace: { views: "number" },
} as const satisfies Record<string, Record<string, Allowed>>;

/** The name of an event that may be sent. */
export type EventName = keyof typeof EVENTS;

/** Who an event is about: the person (null for the Workspace itself, as in the weekly job) and their Workspace. */
export type TrackWho = { personId: string | null; workspaceId: string };

const MAX_NUMBER = 1e9;

/** The properties of an event cut down to its allowlist: unlisted keys and values of the wrong kind are dropped. */
export function allowedProps(event: string, props: Record<string, unknown> | undefined): Record<string, string | number | boolean> | null {
  if (!Object.hasOwn(EVENTS, event)) return null;
  const spec = EVENTS[event as EventName] as Record<string, Allowed>;
  const out: Record<string, string | number | boolean> = {};
  for (const [key, value] of Object.entries(props ?? {})) {
    if (!Object.hasOwn(spec, key)) continue;
    const allowed = spec[key];
    if (allowed === "number") {
      if (typeof value === "number" && Number.isFinite(value) && Math.abs(value) <= MAX_NUMBER) out[key] = value;
    } else if (allowed === "boolean") {
      if (typeof value === "boolean") out[key] = value;
    } else if (typeof value === "string" && allowed.includes(value)) out[key] = value;
  }
  return out;
}

/** The anonymous id of a person (or, with no person, of a Workspace): HMAC-SHA256 with the server's salt, in hex. It
 * is the same every time and does not hold the id it was made from. */
export function distinctId(salt: string, who: TrackWho): string {
  return createHmac("sha256", salt).update(who.personId ? `person:${who.personId}` : `workspace:${who.workspaceId}`).digest("hex");
}

/** The body of PostHog's capture call, or null when the event may not be sent. `uuid` lets PostHog drop a repeat. */
export function captureBody(key: string, salt: string, who: TrackWho, event: string, props?: Record<string, unknown>, uuid?: string): Record<string, unknown> | null {
  const kept = allowedProps(event, props);
  if (!kept) return null;
  return {
    api_key: key,
    event,
    distinct_id: distinctId(salt, who),
    ...(uuid ? { uuid } : {}),
    properties: { ...kept, $groups: { workspace: who.workspaceId }, $process_person_profile: false, $ip: null, $lib: "ziffr-server" },
  };
}

/** A stable id for an event that must be counted once (a Workspace's week), shaped like a UUID. */
export function onceId(...parts: string[]): string {
  const h = createHash("sha256").update(parts.join("|")).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

const GATE_MS = 60_000;
let gate: { on: boolean; at: number } | null = null;

/** Whether the Installation Setting "Product analytics" (ZIFFR_USAGE_STATISTICS) is on: on unless set to "false". Read
 * at most once a minute per process; when the read fails the answer is off, the safe side. Never throws. */
export async function productAnalyticsOn(): Promise<boolean> {
  if (gate && Date.now() - gate.at < GATE_MS) return gate.on;
  let on = false;
  try {
    on = (await settingsInEffectStrict()).ZIFFR_USAGE_STATISTICS?.trim().toLowerCase() !== "false";
  } catch {
    on = false;
  }
  gate = { on, at: Date.now() };
  return on;
}

/** Forgets the minute's answer (tests, and after the setting is saved). */
export function forgetProductAnalyticsGate(): void {
  gate = null;
}

/** Sends one event to PostHog, fire and forget: never throws, never waits for the answer, gives up after two seconds.
 * Call it after the change has succeeded. A no-op without the key and the salt (so on the demo and on every self-hosted
 * Installation), for a host that is not https, and when an Installation Admin switched Product analytics off. */
export function track(who: TrackWho, event: EventName, props?: Record<string, unknown>, opts: { uuid?: string; env?: Record<string, string | undefined>; send?: typeof fetch; on?: () => Promise<boolean> } = {}): void {
  try {
    const env = opts.env ?? process.env;
    const key = env.ZIFFR_POSTHOG_KEY?.trim();
    const salt = env.ZIFFR_ANALYTICS_SALT?.trim();
    if (!key || !salt) return;
    const host = (env.ZIFFR_POSTHOG_HOST?.trim() || "https://eu.i.posthog.com").replace(/\/+$/, "");
    if (!host.startsWith("https://")) return;
    const body = captureBody(key, salt, who, event, props, opts.uuid);
    if (!body) return;
    void (async () => {
      try {
        if (!(await (opts.on ?? productAnalyticsOn)())) return;
        await (opts.send ?? fetch)(`${host}/capture/`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(2000),
        });
      } catch {
        // Analytics never fails a request.
      }
    })();
  } catch {
    // Analytics never fails a request.
  }
}
