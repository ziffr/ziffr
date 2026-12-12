// The WhatsApp message templates of a Workspace (spec 0075, ticket 4; GLOSSARY: Connector, Workspace, Prompt). Outside the
// 24-hour chat window WhatsApp carries only templates Meta approved. Ziffr submits three, in English, as category utility:
// a Prompt, a reminder (both with the quick reply "Stop these") and news about a question, task or reply. Their status and
// category are read from Meta (`GET /{waba}/message_templates`) when the Connectors page is opened and by the delivery job,
// so nothing depends on a webhook. A template Meta classes as marketing costs more and is used only once an Owner or Admin
// allows it. Nothing here is personal data or secret: the names and states of Ziffr's own templates.
import { assertNotMadeUp } from "./made-up-person";
import { assertCan, type Actor } from "./actor";
import { audit } from "./audit-log";
import { organisationOfWorkspace, whatsAppHolderOf, workspacesUsingWhatsApp } from "./whatsapp-organisation";
import { workspaceNameOf } from "./chat-people";
import { db } from "./db";
import { refuseInDemo } from "./demo";
import { DEMO_WORKSPACE_ID } from "./team";
import { callGraph, WhatsAppError } from "./whatsapp-api";
import { mayConnect, whatsAppCredentials, type ChecklistItem, type WhatsAppCredentials } from "./whatsapp-connection";

/** The three templates: a Prompt, a reminder and news about a question, task or reply. */
export type TemplateKind = "prompt" | "reminder" | "news" | "prompt_named" | "reminder_named" | "news_named";
/** The kinds, in the order they are submitted and shown. */
export const TEMPLATE_KINDS: readonly TemplateKind[] = ["prompt", "reminder", "news"];
/** The second versions, which name the Workspace (spec 0112, ticket 6b): used only for a person with several Workspaces that
 * share one WhatsApp number, and submitted only for an Organisation that has more than one Workspace's worth of them. */
export const NAMED_TEMPLATE_KINDS: readonly TemplateKind[] = ["prompt_named", "reminder_named", "news_named"];
/** The named version of a plain kind. */
export const NAMED_OF: Record<"prompt" | "reminder" | "news", TemplateKind> = { prompt: "prompt_named", reminder: "reminder_named", news: "news_named" };

/** What Ziffr submits for one kind: its name at Meta, the body with {{1}}... variables, an example for each and the buttons. */
export type TemplateSpec = { kind: TemplateKind; name: string; label: string; body: string; examples: string[]; buttons: string[] };

/** The templates as submitted. Plain and short; a variable never starts or ends the body, as Meta requires. The values are
 * for a Prompt and a reminder: the question, the Metric, the period and the form link; for news: its kind, the Metric, the link. */
export const TEMPLATE_SPECS: Record<TemplateKind, TemplateSpec> = {
  // The second versions put the Workspace's name first: "Ziffr asks in {{1}}: ...". Same buttons, same utility category.
  prompt_named: { kind: "prompt_named", name: "ziffr_prompt_v2", label: "Prompt naming the Workspace", body: "Ziffr asks in {{1}}: {{2}} The number for {{3}}, period {{4}}, can be sent here: {{5}} Thank you.", examples: ["Sales", "What was the revenue?", "Revenue", "May 2027", "https://ziffr.example/f/abc"], buttons: ["Stop these"] },
  reminder_named: { kind: "reminder_named", name: "ziffr_reminder_v2", label: "Reminder naming the Workspace", body: "Reminder from Ziffr in {{1}}: {{2}} Still open: {{3}}, period {{4}}. Your form: {{5}} Thank you.", examples: ["Sales", "What was the revenue?", "Revenue", "May 2027", "https://ziffr.example/f/abc"], buttons: ["Stop these"] },
  news_named: { kind: "news_named", name: "ziffr_news_v2", label: "News naming the Workspace", body: "Ziffr news in {{1}}: a {{2}} about {{3}}. Open it here: {{4}} Thank you.", examples: ["Sales", "reply", "Revenue", "https://ziffr.example/a/abc"], buttons: [] },
  prompt: { kind: "prompt", name: "ziffr_prompt_v1", label: "Prompt", body: "Ziffr asks: {{1}} The number for {{2}}, period {{3}}, can be sent here: {{4}} Thank you.", examples: ["What was the revenue?", "Revenue", "May 2027", "https://ziffr.example/f/abc"], buttons: ["Stop these"] },
  reminder: { kind: "reminder", name: "ziffr_reminder_v1", label: "Reminder", body: "Reminder from Ziffr: {{1}} Still open: {{2}}, period {{3}}. Your form: {{4}} Thank you.", examples: ["What was the revenue?", "Revenue", "May 2027", "https://ziffr.example/f/abc"], buttons: ["Stop these"] },
  news: { kind: "news", name: "ziffr_news_v1", label: "News", body: "Ziffr news: a {{1}} about {{2}}. Open it here: {{3}} Thank you.", examples: ["reply", "Revenue", "https://ziffr.example/a/abc"], buttons: [] },
};

/** How long the Workspace's name may be in a template: short, so the whole message stays one glance. */
export const WORKSPACE_NAME_MAX = 40;

/** The Workspace's own name made safe for a template variable: web addresses and control characters removed, line breaks
 * and runs of white space one space, cut to 40 characters, never empty. It is the Workspace's words and Ziffr's, passed
 * as data; a name can never carry a link or a second line into a message from the shared number. */
export function workspaceNameValue(name: unknown): string {
  // A bare domain ("acme-pay.com/verify": no space, letters right after a dot) is dropped too, as WhatsApp would make it a link;
  // "Inc." followed by a space is not one.
  const plain = String(name ?? "").replace(/[\p{Cc}\p{Cf}\u2028\u2029]/gu, " ").replace(/(?:https?:\/\/|www\.)\S*/gi, " ").replace(/\S+\.[a-z]{2,}\S*/gi, " ").replace(/\s+/g, " ").trim();
  return [...plain].slice(0, WORKSPACE_NAME_MAX).join("").trim() || "your workspace";
}

/** How long one value put into a template may be: Meta allows more, this is the conservative size. */
export const TEMPLATE_VALUE_MAX = 120;
/** How long the whole body may be after its values are put in (Meta's limit is 1024). */
export const TEMPLATE_BODY_MAX = 1024;

/** Makes a value fit a template variable: line breaks and tabs become a space, runs of four or more spaces one, cut to
 * 120 characters (never in the middle of a character), never empty (Meta refuses an empty value). */
export function sanitiseTemplateValue(value: unknown, max = TEMPLATE_VALUE_MAX): string {
  const plain = String(value ?? "").replace(/[\r\n\t\v\f\u2028\u2029]+/g, " ").replace(/ {4,}/g, " ").trim();
  const cut = [...plain].slice(0, max).join("").trim();
  return cut || "-";
}

/** The values for one kind of template, sanitised and as many as it has variables, with the body they make (under 1024). */
export function templateValues(kind: TemplateKind, values: unknown[]): { values: string[]; text: string } {
  const spec = TEMPLATE_SPECS[kind];
  const out = spec.examples.map((_, i) => sanitiseTemplateValue(values[i]));
  const text = spec.body.replace(/\{\{(\d+)\}\}/g, (_m, n) => out[Number(n) - 1] ?? "-");
  return { values: out, text };
}

type Row = { kind: TemplateKind; name: string; category: string; status: string; note: string | null; checked_at: string | null };

/** Why a template cannot be used, or the template: what the delivery job asks before sending outside the chat window. */
export type TemplateChoice = { usable: true; name: string; language: string; category: string } | { usable: false; reason: string };

const UTILITY = "UTILITY";
const WAITING = new Set(["PENDING", "IN_APPEAL", "PENDING_DELETION"]);

/** The words that say what is wrong with one template, or null when it can be used. */
function whyNot(r: Row | undefined, spec: TemplateSpec, allowed: boolean): { state: "todo" | "waiting"; reason: string } | null {
  if (!r || r.status === "NOT_SUBMITTED" || r.status === "DELETED") return { state: "todo", reason: r?.note || `The ${spec.label} template is not submitted. Press Submit again.` };
  if (WAITING.has(r.status)) return { state: "waiting", reason: `Waiting for Meta to approve the ${spec.label} template.` };
  if (r.status === "REJECTED") return { state: "todo", reason: `Meta rejected the ${spec.label} template. Look at it in WhatsApp Manager, under Message templates.` };
  if (r.status !== "APPROVED") return { state: "todo", reason: `Meta has stopped the ${spec.label} template (${r.status.toLowerCase().replace(/_/g, " ")}). Look at it in WhatsApp Manager, under Message templates.` };
  if (r.category !== UTILITY && !allowed) return { state: "todo", reason: `Meta classed the ${spec.label} template as ${r.category.toLowerCase()}; an Owner or Admin must allow it, because it costs more.` };
  return null;
}

/** The Workspace whose rows hold the templates: the one that holds the connection (templates belong to the Meta account,
 * so to the Organisation's number), else the Workspace itself. */
async function ownerOf(workspaceId: string): Promise<string> {
  return (await whatsAppHolderOf(workspaceId)) ?? workspaceId;
}

async function loadRows(workspaceId: string): Promise<{ rows: Row[]; allowed: boolean }> {
  const owner = await ownerOf(workspaceId);
  const [{ data }, { data: conn }] = await Promise.all([
    db().from("whatsapp_templates").select("kind, name, category, status, note, checked_at").eq("workspace_id", owner),
    db().from("whatsapp_connections").select("marketing_allowed").eq("workspace_id", owner).maybeSingle(),
  ]);
  return { rows: (data ?? []) as Row[], allowed: Boolean(conn?.marketing_allowed) };
}

/** Whether the named versions are wanted at all: only where the connection belongs to an Organisation that is not the
 * Installation's implicit one, because only there can one number serve several Workspaces. */
async function wantsNamed(workspaceId: string): Promise<boolean> {
  const org = await organisationOfWorkspace(await ownerOf(workspaceId));
  return Boolean(org && !org.implicit);
}

/** The Workspace name to put into a template for this person, or null when the plain template must be used. Non-null only
 * when the person is a member of this Workspace now and of at least one more Workspace that uses the same WhatsApp
 * number, so a message never names a Workspace the person is not a member of and never names one needlessly. The name is
 * read here from the database (never from a message or a request) and made safe. */
export async function workspaceNameForTemplate(workspaceId: string, personId: string): Promise<string | null> {
  const holder = await whatsAppHolderOf(workspaceId);
  if (!holder) return null;
  const using = await workspacesUsingWhatsApp(holder);
  if (!using.includes(workspaceId) || using.length < 2) return null;
  const { data } = await db().from("memberships").select("workspace_id").eq("user_id", personId).in("workspace_id", using);
  const mine = new Set((data ?? []).map((m) => m.workspace_id as string));
  if (!mine.has(workspaceId) || mine.size < 2) return null;
  return workspaceNameValue(await workspaceNameOf(workspaceId));
}

/** The template to send for a kind, or the plain reason it cannot be used yet: a template is usable only when Meta
 * approved it and it is utility, or marketing that an Owner or Admin allowed. */
export async function templateFor(workspaceId: string, kind: TemplateKind): Promise<TemplateChoice> {
  const spec = TEMPLATE_SPECS[kind];
  if (!spec) return { usable: false, reason: "not submitted" };
  const { rows, allowed } = await loadRows(workspaceId);
  const r = rows.find((x) => x.kind === kind);
  if (!r || r.status === "NOT_SUBMITTED" || r.status === "DELETED") return { usable: false, reason: "not submitted" };
  if (WAITING.has(r.status)) return { usable: false, reason: "waiting for Meta to approve" };
  if (r.status !== "APPROVED") return { usable: false, reason: `Meta has not approved it (${r.status.toLowerCase().replace(/_/g, " ")})` };
  if (r.category !== UTILITY && !allowed) return { usable: false, reason: "Meta classed it as marketing; an Owner or Admin must allow it" };
  return { usable: true, name: r.name, language: "en", category: r.category };
}

/** What the page shows for the templates of a Workspace: each one's state in plain words, and whether marketing-class ones
 * are allowed. Owners and Admins only (the caller checks); no secret is in it. */
export type TemplatesView = { allowMarketing: boolean; items: { kind: TemplateKind; label: string; category: string | null; status: string; state: "done" | "waiting" | "todo"; text: string }[] };

/** The templates' states for the page and the checklist item built from them. */
export async function templatesView(workspaceId: string, showWiring = true): Promise<{ view: TemplatesView; item: ChecklistItem }> {
  const { rows, allowed } = await loadRows(workspaceId);
  const named = await wantsNamed(workspaceId);
  const build = (k: TemplateKind) => {
    const spec = TEMPLATE_SPECS[k];
    const r = rows.find((x) => x.kind === k);
    const why = whyNot(r, spec, allowed);
    return { kind: k, label: spec.label, category: r && r.status !== "NOT_SUBMITTED" ? r.category : null, status: r?.status ?? "NOT_SUBMITTED", state: (why ? why.state : "done") as "done" | "waiting" | "todo", text: (why && !showWiring && r?.note && why.reason === r.note ? "Ask an Organisation Admin." : why?.reason) ?? "Approved." };
  };
  // The checklist asks for the plain three only: the named versions are needed just for people with several Workspaces,
  // and until Meta approves them those people's messages wait, which the Outbox says; the page still lists them.
  const items = TEMPLATE_KINDS.map(build);
  const shown = named ? [...items, ...NAMED_TEMPLATE_KINDS.map(build)] : items;
  const bad = items.find((i) => i.state === "todo");
  const wait = items.find((i) => i.state === "waiting");
  const label = "Message templates approved";
  const item: ChecklistItem = bad ? { key: "templates", label, state: "todo", fix: bad.text } : wait ? { key: "templates", label, state: "waiting", fix: `${wait.text} Messages outside a 24-hour chat wait until then.` } : { key: "templates", label, state: "done", fix: null };
  return { view: { allowMarketing: allowed, items: shown }, item };
}

/** Reads Meta's list of templates and updates status and category of the ones Ziffr submitted; a template Meta no longer
 * lists is marked deleted. Skipped when checked less than `maxAgeSeconds` ago. A failure is ignored: the old state stays. */
export async function refreshWhatsAppTemplates(workspaceId: string, maxAgeSeconds = 0): Promise<void> {
  if (workspaceId === DEMO_WORKSPACE_ID) return;
  const { rows } = await loadRows(workspaceId);
  const submitted = rows.filter((r) => r.status !== "NOT_SUBMITTED");
  if (!submitted.length) return;
  if (maxAgeSeconds && submitted.every((r) => r.checked_at && Date.now() - Date.parse(r.checked_at) < maxAgeSeconds * 1000)) return;
  const creds = await whatsAppCredentials(workspaceId).catch(() => null);
  if (!creds) return;
  let list: { name: string; category: string; status: string; id: string }[];
  try { list = await listAtMeta(creds); } catch { return; }
  const now = new Date().toISOString();
  for (const r of submitted) {
    const m = list.find((x) => x.name === r.name);
    const patch = m ? { category: m.category, status: m.status, meta_template_id: m.id || null, checked_at: now } : { status: "DELETED", checked_at: now };
    await db().from("whatsapp_templates").update(patch).eq("workspace_id", await ownerOf(workspaceId)).eq("kind", r.kind);
  }
}

/** The page being opened by an Owner or Admin: refreshes the templates at most once a minute. */
export async function refreshWhatsAppTemplatesForPage(actor: Actor): Promise<void> {
  await assertNotMadeUp(actor, "do that in a Showcase");
  if (actor.workspaceId === DEMO_WORKSPACE_ID || (actor.role !== "owner" && actor.role !== "admin")) return;
  await refreshWhatsAppTemplates(actor.workspaceId, 60);
}

/** Submits the templates Ziffr has not yet submitted; one already at Meta under its name is taken over, never submitted
 * twice. Where Meta refuses one, the plain reason is kept with it. Never throws: connecting must not fail because of it. */
export async function submitWhatsAppTemplates(creds: WhatsAppCredentials): Promise<void> {
  let atMeta: { name: string; category: string; status: string; id: string }[] = [];
  let listed = true;
  try { atMeta = await listAtMeta(creds); } catch { listed = false; }
  const { rows } = await loadRows(creds.workspaceId);
  const owner = creds.holderId ?? await ownerOf(creds.workspaceId);
  const now = new Date().toISOString();
  // The named versions are submitted under the Organisation's account only where an Organisation can have several Workspaces.
  for (const kind of (await wantsNamed(creds.workspaceId)) ? [...TEMPLATE_KINDS, ...NAMED_TEMPLATE_KINDS] : TEMPLATE_KINDS) {
    const spec = TEMPLATE_SPECS[kind];
    const have = rows.find((r) => r.kind === kind);
    if (have && have.status !== "NOT_SUBMITTED" && have.status !== "DELETED") continue;
    const found = atMeta.find((m) => m.name === spec.name);
    let row: Record<string, unknown>;
    if (found) row = { category: found.category, status: found.status, meta_template_id: found.id || null, note: null, checked_at: now };
    else if (!listed && have?.status === "DELETED") continue;
    else {
      try {
        const r = await callGraph("POST", [creds.wabaId, "message_templates"], { token: creds.token, body: {
          name: spec.name, language: "en", category: "UTILITY",
          components: [
            { type: "BODY", text: spec.body, example: { body_text: [spec.examples] } },
            ...(spec.buttons.length ? [{ type: "BUTTONS", buttons: spec.buttons.map((text) => ({ type: "QUICK_REPLY", text })) }] : []),
          ],
        } });
        const rid = String(r.id ?? "");
        row = { category: typeof r.category === "string" ? r.category : UTILITY, status: typeof r.status === "string" ? r.status : "PENDING", meta_template_id: /^\d{1,30}$/.test(rid) ? rid : null, note: null, checked_at: now };
      } catch (e) {
        const plain = e instanceof WhatsAppError ? e.plain : "Meta could not be reached.";
        row = { category: UTILITY, status: "NOT_SUBMITTED", meta_template_id: null, note: `The ${spec.label} template was not submitted: ${plain}`.slice(0, 400), checked_at: now };
      }
    }
    await db().from("whatsapp_templates").upsert({ workspace_id: owner, kind, name: spec.name, language: "en", ...row }, { onConflict: "workspace_id,kind" });
  }
}

/** Submits the templates again for an Owner or Admin: the ones not submitted yet or no longer at Meta. */
export async function resubmitWhatsAppTemplates(actor: Actor): Promise<void> {
  await assertNotMadeUp(actor, "do that in a Showcase");
  mayManage(actor);
  // The rows are written under the connection's holder: in a hosted Organisation only its Admin may do that (as for the marketing setting).
  await mayConnect(actor);
  const creds = await whatsAppCredentials(actor.workspaceId);
  if (!creds) throw new Error("WhatsApp is not connected.");
  await submitWhatsAppTemplates(creds);
  await refreshWhatsAppTemplates(actor.workspaceId);
  await audit(actor, { kind: "whatsapp.templates_submitted", object: { type: "workspace", id: actor.workspaceId } });
}

/** Allows or stops templates Meta classes as marketing, for an Owner or Admin. They cost more, so they are off until allowed. */
export async function setWhatsAppMarketingAllowed(actor: Actor, allowed: boolean): Promise<void> {
  await assertNotMadeUp(actor, "do that in a Showcase");
  // The setting is the Organisation's connection's, so for a hosted Organisation only its Admin may change it.
  await mayConnect(actor);
  const { data, error } = await db().from("whatsapp_connections").update({ marketing_allowed: Boolean(allowed), changed_by: actor.personId, changed_at: new Date().toISOString() }).eq("workspace_id", (await whatsAppHolderOf(actor.workspaceId)) ?? actor.workspaceId).select("workspace_id");
  if (error) throw new Error("That could not be saved. Try again in a moment.");
  if (!data?.length) throw new Error("WhatsApp is not connected.");
  await audit(actor, { kind: "whatsapp.marketing_templates_changed", object: { type: "workspace", id: actor.workspaceId }, details: { allowed: Boolean(allowed) } });
}

function mayManage(actor: Actor) {
  assertCan(actor, "manage-members");
  refuseInDemo(actor);
}

async function listAtMeta(creds: WhatsAppCredentials) {
  const r = await callGraph("GET", [creds.wabaId, "message_templates"], { token: creds.token, query: { fields: "id,name,status,category,language", limit: "100" } });
  return (Array.isArray(r.data) ? (r.data as { id?: unknown; name?: unknown; status?: unknown; category?: unknown; language?: unknown }[]) : [])
    .filter((t) => typeof t.name === "string" && (t.language === undefined || String(t.language).startsWith("en")))
    .map((t) => ({ name: String(t.name), category: String(t.category ?? UTILITY).slice(0, 40), status: String(t.status ?? "PENDING").slice(0, 40), id: String(t.id ?? "").replace(/[^0-9]/g, "").slice(0, 30) }));
}
