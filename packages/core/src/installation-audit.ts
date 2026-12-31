// The Installation's audit as a page (spec 0084 ticket B7; GLOSSARY: Installation Admin): who (an id), what (a kind), which
// id it was about, when and from which network address. Never a name, an email address or content. Every filter is
// checked here by shape against a fixed list; none is built from text.
import { assertInstallationAdmin, type InstallationActor } from "./installation-admins";
import { db } from "./db";

/** Lines on a page. */
export const AUDIT_PAGE_SIZE = 50;

/** The kinds an operator action or setting change may have; a filter outside this list is dropped. */
export const AUDIT_KINDS = [
  "announcement.changed", "announcement.created", "announcement.deleted", "announcement.switched_off", "announcement.switched_on",
  "feature_access.account_set", "feature_access.size_set", "installation_admin.added", "installation_admin.removed", "installation.claimed", "license.expired", "license.installed", "license.refused", "license.renewed",
  "organisation.admin_named", "person.data_downloaded", "practice_workspace.made", "practice_workspace.removed", "setting.removed", "setting.set", "setting.test_email", "setting.test_mailbox",
  "session.expired", "session.signed_out", "session.signed_out_everywhere", "setting.test_replies", "setting.test_telegram", "trial_limits.set", "usage_key.made", "usage_key.revoked",
  "user.blocked", "user.unblocked", "user.signed_out", "user.items_ended", "user.run_secrets_reset", "user.deleting", "user.deleted", "user.delete_failed",
  "workspace_limit.removed", "workspace_limit.set", "raw_allowance.removed", "raw_allowance.set", "workspace.cancelled", "workspace.closed", "workspace.reopened", "workspace.key_changed",
  "workspace.key_destroyed", "workspace.deleted_unused", "workspace.deleted_now", "workspace.trial_ended", "workspace.trial_extended", "account_deletion.admin_cancelled", "operator_import.workspace", "operator_import.organisation", "workspace.deletion_cancelled_admin",
] as const;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** One line of the page: ids, a kind, a time and the address. Nothing else is ever selected. */
export type AuditPageLine = { id: number; at: string; actorId: string | null; kind: string; targetId: string | null; networkAddress: string | null };

/** What the page may ask for; anything malformed is ignored, not passed on. */
export type AuditFilters = { person?: string; kind?: string; target?: string; from?: string; to?: string; page?: string };

/** The filters as they were understood, for drawing the form again. */
export type AuditFiltersUsed = { person: string; kind: string; target: string; from: string; to: string };

/** A real calendar day as "yyyy-mm-dd", or null. */
function day(raw: unknown): string | null {
  if (typeof raw !== "string" || !DAY.test(raw)) return null;
  const d = new Date(`${raw}T00:00:00Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== raw ? null : raw;
}

/** A page of the Installation's audit, newest first, narrowed by the filters. Installation Admins only. */
export async function installationAuditPage(actor: InstallationActor, filters: AuditFilters = {}): Promise<{ lines: AuditPageLine[]; total: number; page: number; pages: number; used: AuditFiltersUsed }> {
  await assertInstallationAdmin(actor);
  const person = typeof filters.person === "string" && UUID.test(filters.person.trim()) ? filters.person.trim().toLowerCase() : "";
  const target = typeof filters.target === "string" && UUID.test(filters.target.trim()) ? filters.target.trim().toLowerCase() : "";
  const kind = typeof filters.kind === "string" && (AUDIT_KINDS as readonly string[]).includes(filters.kind) ? filters.kind : "";
  const from = day(filters.from) ?? "";
  const to = day(filters.to) ?? "";
  const pageNo = /^\d{1,6}$/.test(String(filters.page ?? "")) ? Math.max(1, Number(filters.page)) : 1;
  let q = db().from("installation_audit_events").select("id, at, actor_id, kind, subject, network_address", { count: "exact" });
  if (person) q = q.eq("actor_id", person);
  if (kind) q = q.eq("kind", kind);
  if (target) q = q.like("subject", `%${target}%`); // `target` is a checked id, so it holds no wildcard; some subjects are several ids
  if (from) q = q.gte("at", `${from}T00:00:00Z`);
  if (to) q = q.lt("at", new Date(new Date(`${to}T00:00:00Z`).getTime() + 86_400_000).toISOString());
  const { data, count, error } = await q.order("id", { ascending: false }).range((pageNo - 1) * AUDIT_PAGE_SIZE, pageNo * AUDIT_PAGE_SIZE - 1);
  if (error) throw new Error("The audit could not be read.");
  const total = count ?? 0;
  const lines = (data ?? []).map((r) => ({
    id: Number(r.id), at: r.at as string, actorId: (r.actor_id as string | null) ?? null, kind: r.kind as string,
    // A subject that is not an id (a setting's name, a typed word) is never passed on.
    targetId: typeof r.subject === "string" && r.subject.split(" ").every((id) => UUID.test(id)) ? r.subject : null,
    networkAddress: (r.network_address as string | null) ?? null,
  }));
  return { lines, total, page: pageNo, pages: Math.max(1, Math.ceil(total / AUDIT_PAGE_SIZE)), used: { person, kind, target, from, to } };
}
