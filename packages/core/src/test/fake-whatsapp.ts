// A fake Graph API for tests (spec 0075, testing decisions): a real HTTP server on this machine that answers the calls
// Ziffr makes to Meta for the WhatsApp Cloud API the way Meta documents them, and records every call. The core reaches it
// through ZIFFR_WHATSAPP_API_URL, as it would reach graph.facebook.com; nothing inside the core is replaced.
import { createServer, type Server } from "node:http";
import { randomBytes } from "node:crypto";

/** One call the fake received: the method, the path without its version, query, JSON body and the bearer token. */
export type FakeGraphCall = { method: string; path: string; query: Record<string, string>; body: Record<string, unknown> | null; token: string | null };

/** A phone number of a fake WhatsApp account. */
export type FakeNumber = { id: string; display_phone_number: string; status: string };

/** A message template at Meta, as the fake keeps it. */
export type FakeTemplate = { id: string; name: string; language: string; category: string; status: string; components: unknown[] };

/** What a test gets for one Meta account: what an Owner would copy from the App Dashboard. */
export type FakeAccount = { appId: string; appSecret: string; token: string; wabaId: string; numbers: FakeNumber[] };

/** One message the fake took for sending: free text, or a template with its name, language and body values. */
export type FakeSent = { id: string; phoneId: string; to: string; type: "text" | "template" | "interactive"; text: string | null; buttons?: { id: string; title: string }[]; template: { name: string; language: { code: string }; components: { type: string; parameters: { type: string; text: string }[] }[] } | null };

/** The settings that turn the real WhatsApp connection on for a test, pointing at the fake. */
export const WHATSAPP_SETTINGS = { ZIFFR_WHATSAPP_PREVIEW: "1", ZIFFR_SECRETS_KEY: Buffer.alloc(32, 7).toString("base64"), ZIFFR_SITE_URL: "https://ziffr.example.test" };

const digits = (n: number) => Array.from(randomBytes(n), (b) => b % 10).join("").replace(/^0/, "1");

/** Starts the fake and sets the WhatsApp settings; `stop` ends it and puts the settings back. */
export async function fakeWhatsApp() {
  const calls: FakeGraphCall[] = [];
  const sent: FakeSent[] = [];
  const apps = new Map<string, string>(); // app id -> secret
  const tokens = new Map<string, { appId: string; scopes: string[]; wabas: string[]; namesWaba: boolean }>();
  const wabas = new Map<string, FakeNumber[]>();
  const templates = new Map<string, FakeTemplate[]>(); // waba id -> templates
  const subscribed = new Map<string, { override_callback_uri?: string; verify_token?: string }>();
  const fails: { match: RegExp; status: number; code: number; times: number }[] = [];
  const server: Server = createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => { raw += c; });
    req.on("end", () => {
      const url = new URL(String(req.url), "http://x");
      const path = url.pathname.replace(/^\/v\d+\.\d+/, "");
      const token = /^Bearer (.+)$/.exec(String(req.headers.authorization ?? ""))?.[1] ?? null;
      let body: Record<string, unknown> | null = null;
      try { body = raw ? (JSON.parse(raw) as Record<string, unknown>) : null; } catch { /* not JSON */ }
      const method = String(req.method);
      calls.push({ method, path, query: Object.fromEntries(url.searchParams), body, token });
      const send = (status: number, json: unknown) => { res.writeHead(status, { "content-type": "application/json" }); res.end(JSON.stringify(json)); };
      const error = (status: number, code: number) => send(status, { error: { message: "fake", type: "OAuthException", code } });
      const f = fails.find((x) => x.times > 0 && x.match.test(`${method} ${path}`));
      if (f) { f.times--; return error(f.status, f.code); }
      if (method === "GET" && path === "/debug_token") {
        const [appId, secret] = String(token ?? "").split("|");
        if (!appId || apps.get(appId) !== secret) return error(400, 190);
        const t = tokens.get(url.searchParams.get("input_token") ?? "");
        if (!t) return send(200, { data: { app_id: appId, is_valid: false } });
        return send(200, { data: { app_id: t.appId, is_valid: true, type: "SYSTEM_USER", scopes: t.scopes, granular_scopes: t.namesWaba ? [{ scope: "whatsapp_business_management", target_ids: t.wabas }] : [] } });
      }
      const t = token ? tokens.get(token) : undefined;
      if (!t) return error(400, 190);
      let m = /^\/(\d+)\/phone_numbers$/.exec(path);
      if (m && method === "GET") return t.wabas.includes(m[1]) ? send(200, { data: wabas.get(m[1]) ?? [] }) : error(400, 100);
      m = /^\/(\d+)\/register$/.exec(path);
      if (m && method === "POST") {
        const number = [...wabas.values()].flat().find((n) => n.id === m![1]);
        if (!number) return error(400, 100);
        if (!/^\d{6}$/.test(String(body?.pin ?? ""))) return error(400, 133005);
        number.status = "CONNECTED";
        return send(200, { success: true });
      }
      m = /^\/(\d+)\/subscribed_apps$/.exec(path);
      if (m && t.wabas.includes(m[1])) {
        if (method === "POST") { subscribed.set(m[1], { override_callback_uri: String(body?.override_callback_uri ?? ""), verify_token: String(body?.verify_token ?? "") }); return send(200, { success: true }); }
        if (method === "DELETE") { subscribed.delete(m[1]); return send(200, { success: true }); }
      }
      m = /^\/(\d+)\/message_templates$/.exec(path);
      if (m && t.wabas.includes(m[1])) {
        const list = templates.get(m[1]) ?? [];
        if (method === "GET") return send(200, { data: list.map((x) => ({ id: x.id, name: x.name, language: x.language, category: x.category, status: x.status })) });
        if (method === "POST") {
          const name = String(body?.name ?? "");
          const language = String(body?.language ?? "");
          const comps = Array.isArray(body?.components) ? (body.components as { type?: string; text?: string; example?: { body_text?: unknown[][] }; buttons?: unknown[] }[]) : [];
          const bodyC = comps.find((c) => c.type === "BODY");
          if (!/^[a-z0-9_]{1,512}$/.test(name) || !language || !["UTILITY", "MARKETING", "AUTHENTICATION"].includes(String(body?.category)) || !bodyC?.text) return error(400, 100);
          // Meta wants an example for every variable.
          const vars = new Set(bodyC.text.match(/\{\{\d+\}\}/g) ?? []).size;
          if (vars && (bodyC.example?.body_text?.[0]?.length ?? 0) !== vars) return error(400, 100);
          if (list.some((x) => x.name === name && x.language === language)) return send(400, { error: { message: "fake", type: "OAuthException", code: 100, error_subcode: 2388024 } });
          const made = { id: digits(15), name, language, category: String(body?.category), status: "PENDING", components: comps };
          templates.set(m[1], [...list, made]);
          return send(200, { id: made.id, status: made.status, category: made.category });
        }
      }
      m = /^\/(\d+)\/messages$/.exec(path);
      if (m && method === "POST") {
        const number = [...wabas.values()].flat().find((n) => n.id === m![1]);
        if (!number) return error(400, 100);
        const to = String(body?.to ?? "");
        const type = String(body?.type ?? "");
        if (!/^\d{5,20}$/.test(to) || !["text", "template", "interactive"].includes(type)) return error(400, 100);
        const id = `wamid.${randomBytes(12).toString("hex")}`;
        sent.push({ id, phoneId: m[1], to, type: type as "text" | "template" | "interactive", text: type === "text" ? String((body?.text as { body?: unknown })?.body ?? "") : type === "interactive" ? String(((body?.interactive as { body?: { text?: unknown } })?.body?.text) ?? "") : null, ...(type === "interactive" ? { buttons: (((body?.interactive as { action?: { buttons?: { reply?: { id?: string; title?: string } }[] } })?.action?.buttons) ?? []).map((b) => ({ id: String(b.reply?.id ?? ""), title: String(b.reply?.title ?? "") })) } : {}), template: type === "template" ? (body?.template as FakeSent["template"]) : null });
        return send(200, { messaging_product: "whatsapp", contacts: [{ input: to, wa_id: to }], messages: [{ id }] });
      }
      return error(404, 100);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as { port: number }).port;
  const saved: Record<string, string | undefined> = {};
  for (const [k, v] of Object.entries({ ...WHATSAPP_SETTINGS, ZIFFR_WHATSAPP_API_URL: `http://127.0.0.1:${port}/v27.0` })) { saved[k] = process.env[k]; process.env[k] = v; }
  return {
    calls,
    /** Messages the fake took for sending, in order. */
    sent,
    /** Calls of one kind, such as `POST subscribed_apps`: the method and the last segment of the path. */
    of: (method: string, last: string) => calls.filter((c) => c.method === method && c.path.endsWith(`/${last}`)),
    /** What Meta holds as subscribed for a WhatsApp account. */
    subscription: (wabaId: string) => subscribed.get(wabaId) ?? null,
    /** A fresh Meta account: an app with its secret, a WhatsApp account with numbers, and a system user's token. */
    account(over: { scopes?: string[]; numbers?: Partial<FakeNumber>[]; namesWaba?: boolean; appId?: string } = {}): FakeAccount {
      const appId = over.appId ?? digits(15);
      const appSecret = apps.get(appId) ?? randomBytes(16).toString("hex");
      apps.set(appId, appSecret);
      const wabaId = digits(15);
      const numbers = (over.numbers ?? [{}]).map((n) => ({ id: digits(15), display_phone_number: "+1 555 010 0100", status: "CONNECTED", ...n }));
      wabas.set(wabaId, numbers);
      const token = `EAAG${randomBytes(24).toString("hex")}`;
      tokens.set(token, { appId, scopes: over.scopes ?? ["business_management", "whatsapp_business_messaging", "whatsapp_business_management"], wabas: [wabaId], namesWaba: over.namesWaba ?? true });
      return { appId, appSecret, token, wabaId, numbers };
    },
    /** The templates Meta holds for a WhatsApp account. */
    templates: (wabaId: string) => templates.get(wabaId) ?? [],
    /** Meta decides about a template: sets its status and, where it re-classes it, its category. */
    setTemplate: (wabaId: string, name: string, to: { status?: string; category?: string }) => {
      const t = (templates.get(wabaId) ?? []).find((x) => x.name === name);
      if (!t) throw new Error(`No template ${name}`);
      Object.assign(t, to);
    },
    /** Meta no longer lists a template. */
    removeTemplate: (wabaId: string, name: string) => { templates.set(wabaId, (templates.get(wabaId) ?? []).filter((x) => x.name !== name)); },
    /** The next `times` calls matching "METHOD /path" fail the way Meta fails, with this HTTP status and error code. */
    fail: (match: RegExp, how: { status?: number; code?: number }, times = 1) => { fails.push({ match, status: how.status ?? 400, code: how.code ?? 100, times }); },
    stop: async () => {
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
      for (const [k, v] of Object.entries(saved)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
    },
  };
}
