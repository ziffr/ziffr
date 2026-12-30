// The Organisation Log screen's read (GLOSSARY: Organisation Log, Organisation Admin; spec 0114). One page of the log for one of
// its Organisation Admins: who did what, to whom, when, with small counts. Never a Metric, a value or a note's text. Names are read
// from the profile when shown, so an erased person is "a former person". A Workspace's name appears only where the people list
// would show that Workspace too. Reads fail closed: an error throws, it never returns an empty list.
import { db } from "./db";
import { organisationActor } from "./organisations";
import { assertOrganisationAdminScreens } from "./organisation-gate";
import { ORGANISATION_LOG_KINDS, type OrganisationLogKind } from "./organisation-log";
import { wordOrganisationLogLine, type OrganisationLogWords } from "./organisation-log-words";
import { DEMO_WORKSPACE_ID } from "./team";

/** One line as the screen shows it. */
export type OrganisationLogEntry = { id: number; kind: OrganisationLogKind; at: string; text: string; actor: string | null; subject: string | null; subjectEmail: string | null };
/** One page of the log. */
export type OrganisationLogPage = { entries: OrganisationLogEntry[]; total: number; page: number; pageSize: number; kinds: readonly OrganisationLogKind[];
  /** True when the log names more lines than the search reads, so older lines may be missing; depends on this Organisation's log only, never on other people on the Installation. */
  tooBroad: boolean };

const PAGE_SIZE = 25;
const MAX_PAGE = 1000;
const MAX_SEARCH = 100;
const MAX_MATCHES = 2000;
/** How many log lines per column are read to learn which people the log names; more than this and the search asks to be narrowed. */
export const MAX_LOG_PEOPLE_ROWS = 5000;
const PROFILE_CHUNK = 100;
const FORMER = "a former person";
const ROLES = new Set(["owner", "admin", "member", "guest"]);

const text = (v: unknown): string | undefined => (typeof v === "string" && v ? v.slice(0, 60) : undefined);
/** A stored day (YYYY-MM-DD) in words, e.g. "3 March 2027". */
const day = (v: unknown): string | undefined =>
  typeof v === "string" && /^2\d{3}-\d{2}-\d{2}$/.test(v) ? new Date(`${v}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }) : undefined;

/** Makes a search term safe for ilike: `\`, `%`, `_` are escaped (`*` is dropped by the caller). */
function likePattern(term: string): string {
  return `%${term.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}

const count = (v: unknown): number | undefined => (typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 100000 ? v : undefined);

/** One page of the Organisation Log, newest first, for an Organisation Admin; filter by kind (one of the known kinds) and by person (name or email). */
export async function organisationLog(actor: { personId: string; organisationId: string }, options: { page?: number; kind?: string; person?: string } = {}): Promise<OrganisationLogPage> {
  const admin = await organisationActor(actor, actor.organisationId);
  await assertOrganisationAdminScreens(admin.organisationId);
  const page = Number.isInteger(options.page) && (options.page as number) >= 1 && (options.page as number) <= MAX_PAGE ? (options.page as number) : 1;
  const kind = typeof options.kind === "string" && (ORGANISATION_LOG_KINDS as readonly string[]).includes(options.kind) ? (options.kind as OrganisationLogKind) : null;
  const asked = typeof options.person === "string" ? options.person.trim().slice(0, MAX_SEARCH) : "";
  // `*` is PostgREST's own wildcard and is dropped; a term that was only wildcards matches nobody, never everybody.
  const term = asked.replace(/[*]/g, "");
  const nobody = asked !== "" && term === "";
  const cols = "id, kind, actor_id, subject_person_id, workspace_id, details, created_at";
  type Row = { id: number; kind: OrganisationLogKind; actor_id: string | null; subject_person_id: string | null; workspace_id: string | null; details: Record<string, unknown> | null; created_at: string };
  const from = (page - 1) * PAGE_SIZE;
  let rows: Row[] = [];
  let total = 0;
  let tooBroad = false;

  if (nobody) {
    total = 0;
  } else if (!term) {
    let q = db().from("organisation_log").select(cols, { count: "exact" }).eq("organisation_id", admin.organisationId);
    if (kind) q = q.eq("kind", kind);
    const { data, error, count: n } = await q.order("id", { ascending: false }).range(from, from + PAGE_SIZE - 1);
    if (error || n === null) throw new Error("The Organisation Log could not be read.");
    rows = (data ?? []) as unknown as Row[];
    total = n;
  } else {
    // People first (parameterised ilike, never a built filter string), then the log lines that name any of them.
    const pattern = likePattern(term);
    // Only people who appear in THIS Organisation's log are looked at, so the search can neither show nor count anyone elsewhere on the
    // Installation: a term that matches nobody here answers the same as one that matches nobody anywhere.
    const inLog = new Set<string>();
    for (const column of ["actor_id", "subject_person_id"] as const) {
      const { data, error } = await db().from("organisation_log").select(column).eq("organisation_id", admin.organisationId).not(column, "is", null).order("id", { ascending: false }).limit(MAX_LOG_PEOPLE_ROWS);
      if (error) throw new Error("The Organisation Log could not be read.");
      for (const r of (data ?? []) as unknown as Record<string, string>[]) inLog.add(String(r[column]));
      if ((data ?? []).length >= MAX_LOG_PEOPLE_ROWS) tooBroad = true; // older lines may name people not looked at: depends on this Organisation's log only
    }
    const matched = new Set<string>();
    const candidates = [...inLog];
    for (let i = 0; i < candidates.length; i += PROFILE_CHUNK) {
      const chunk = candidates.slice(i, i + PROFILE_CHUNK);
      const [byName, byEmail] = await Promise.all([
        db().from("profiles").select("id").in("id", chunk).is("erased_at", null).ilike("name", pattern),
        db().from("profiles").select("id").in("id", chunk).is("erased_at", null).ilike("email", pattern),
      ]);
      if (byName.error || byEmail.error) throw new Error("The Organisation Log could not be read.");
      for (const p of [...(byName.data ?? []), ...(byEmail.data ?? [])]) matched.add(String(p.id));
    }
    const ids = [...matched];
    const found = new Set<number>();
    // In chunks: thousands of ids in one request are too large to send.
    for (let i = 0; i < ids.length; i += PROFILE_CHUNK) {
      for (const column of ["actor_id", "subject_person_id"] as const) {
        let q = db().from("organisation_log").select("id").eq("organisation_id", admin.organisationId).in(column, ids.slice(i, i + PROFILE_CHUNK));
        if (kind) q = q.eq("kind", kind);
        const { data, error } = await q.order("id", { ascending: false }).limit(MAX_MATCHES);
        if (error) throw new Error("The Organisation Log could not be read.");
        for (const r of data ?? []) found.add(Number(r.id));
        // The cap applies to each query: at it, the lines are no longer the newest overall, so say "type more" rather than show a partial list as whole.
        if ((data ?? []).length >= MAX_MATCHES) tooBroad = true;
      }
    }
    const sorted = [...found].sort((a, b) => b - a);
    total = sorted.length;
    const pageIds = sorted.slice(from, from + PAGE_SIZE);
    if (pageIds.length) {
      const { data, error } = await db().from("organisation_log").select(cols).eq("organisation_id", admin.organisationId).in("id", pageIds).order("id", { ascending: false });
      if (error) throw new Error("The Organisation Log could not be read.");
      rows = (data ?? []) as unknown as Row[];
    }
  }

  const personIds = [...new Set(rows.flatMap((r) => [r.actor_id, r.subject_person_id]).filter((x): x is string => !!x))];
  const workspaceIds = [...new Set(rows.map((r) => r.workspace_id).filter((x): x is string => !!x))];
  const [people, spaces] = await Promise.all([
    personIds.length ? db().from("profiles").select("id, name, email, erased_at").in("id", personIds) : Promise.resolve({ data: [], error: null }),
    workspaceIds.length ? db().from("workspaces").select("id, name").eq("organisation_id", admin.organisationId).in("id", workspaceIds)
      .neq("id", DEMO_WORKSPACE_ID).is("practice_for", null).is("trial_ends_at", null).is("closed_because", null) : Promise.resolve({ data: [], error: null }),
  ]);
  if (people.error || spaces.error) throw new Error("The Organisation Log could not be read.");
  const who = new Map((people.data ?? []).map((p) => [String(p.id), p as { name: string | null; email: string | null; erased_at: string | null }]));
  const names = new Map((spaces.data ?? []).map((w) => [String(w.id), String(w.name)]));
  const nameOf = (id: string | null): { name: string | null; email: string | null } => {
    if (!id) return { name: null, email: null };
    const p = who.get(id);
    if (!p || p.erased_at || (!p.name && !p.email)) return { name: FORMER, email: null };
    return { name: p.name || p.email, email: p.email };
  };

  const entries = rows.map((r): OrganisationLogEntry => {
    const a = nameOf(r.actor_id);
    const s = nameOf(r.subject_person_id);
    const d = r.details ?? {};
    const words: OrganisationLogWords = {
      kind: r.kind, actor: a.name, subject: s.name, // A Workspace Transfer's line says the name as it was: the Workspace may be gone to another Organisation, whose names are not read here.
      workspace: r.kind.startsWith("Workspace move") ? (text(d.workspaceName) ?? null) : r.workspace_id ? (names.get(r.workspace_id) ?? null) : null,
      workspaces: count(d.workspaces), addresses: count(d.addresses), invited: count(d.invited), failed: count(d.failed),
      role: typeof d.role === "string" && ROLES.has(d.role) ? d.role : undefined, note: d.note === true ? true : undefined,
      removed: typeof d.removed === "boolean" ? d.removed : undefined,
      plan: text(d.plan), paid: d.paid === true, comingPlan: text(d.coming_plan), comingOn: day(d.coming_on), withdrawn: d.withdrawn === true,
    };
    return { id: Number(r.id), kind: r.kind, at: r.created_at, text: wordOrganisationLogLine(words), actor: a.name, subject: s.name, subjectEmail: s.email };
  });
  return { entries, total, page, pageSize: PAGE_SIZE, kinds: ORGANISATION_LOG_KINDS, tooBroad };
}
