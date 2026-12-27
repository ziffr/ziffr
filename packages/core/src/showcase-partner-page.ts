// What a Showcase Partner's screen reads (GLOSSARY: Showcase Partner, Showcase Admin, Showcase Builder, Showcase Key, Access Word;
// spec 0101 ticket 13): the Partner a signed-in person belongs to, its Showcases with the days they have left, the Keys by prefix,
// the Partner's people (for its Admins), and for one Showcase its Access Words and a count of its visits.
// SECURITY: nothing here queries for another Partner. Each read goes through a function that takes the acting person and checks
// their role in the Partner (showcase-service.ts, showcase-keys.ts, showcase-word-api.ts); the Partner is looked up from the person,
// never from the request. A Builder reads their own keys only, an Admin the Partner's; no secret, hash or Access Word is returned
// here (a word exists in the answer of `makePartnerWord`, once). A person who came by a sign-in link (`showcase login`) is shown no keys and
// no people: the session does no more than the key that made it, and a key reads neither. Visits are counts and the latest few rows (a label the Builder
// typed, a time, a device class), the same the API gives.
import { db } from "./db";
import type { InstallationActor } from "./installation-admins";
import { listShowcaseKeys, type ShowcaseKeyScope } from "./showcase-keys";
import { holdsPartnerAdminRole, listPartnerPeople, listShowcases, myPartner, partnersAreHosted, type ShowcasePartner, type ShowcaseRole, type ShowcaseServiceActor } from "./showcase-service";
import { ShowcaseRefused, showcasesAreOn } from "./showcase-switch";
import { listPartnerWords, partnerVisits } from "./showcase-word-api";

const DAY_MS = 86_400_000;

/** A Partner the person belongs to and whether they are an Admin of it. */
export type PartnerSeat = { partner: ShowcasePartner; isAdmin: boolean };

/** The Partners the person is a Builder or Admin of; where the Installation has one implicit Partner, that one for an Installation
 * Admin. Nothing for anyone else, and nothing while Showcases are off. */
export async function partnerSeatsOf(actor: InstallationActor): Promise<PartnerSeat[]> {
  if (typeof actor?.personId !== "string" || !actor.personId || !(await showcasesAreOn())) return [];
  if (!(await partnersAreHosted())) {
    const partner = await myPartner(actor).catch((e) => { if (e instanceof ShowcaseRefused) return null; throw e; });
    return partner ? [{ partner, isAdmin: true }] : [];
  }
  const { data } = await db().from("showcase_partner_people").select("role, showcase_partners(id, slug, name, status, max_showcases)").eq("person_id", actor.personId);
  const seats = new Map<string, PartnerSeat>();
  for (const r of data ?? []) {
    const p = r.showcase_partners as unknown as { id: string; slug: string; name: string; status: "active" | "suspended"; max_showcases: number } | null;
    if (!p) continue;
    const seat = seats.get(p.id) ?? { partner: { id: p.id, slug: p.slug, name: p.name, status: p.status, maxShowcases: p.max_showcases }, isAdmin: false };
    if ((r.role as ShowcaseRole) === "admin") seat.isAdmin = true;
    seats.set(p.id, seat);
  }
  return [...seats.values()].sort((a, b) => a.partner.name.localeCompare(b.partner.name));
}

/** A Showcase as the Partner's screen lists it. `daysLeft` rounds up, so "1" is the last day; 0 means it has ended. */
export type PartnerShowcaseRow = { name: string; state: string; expiresAt: string; daysLeft: number; warning: string | null; attention: string | null };
/** A Showcase Key by its prefix; never a secret or a hash. `mine` is the actor's own. */
export type PartnerKeyRow = { id: string; name: string; prefix: string; scopes: ShowcaseKeyScope[]; limited: boolean; person: string; mine: boolean; expiresAt: string; revoked: boolean; lastUsedAt: string | null };
/** One of the Partner's people. */
export type PartnerPersonRow = { name: string; role: ShowcaseRole };
/** The whole page of a Partner. `people` is for Admins only (null for a Builder, and for anyone who came by a sign-in link, whose
 * `keys` are empty too). */
export type PartnerPage = { partner: ShowcasePartner; isAdmin: boolean; showcases: PartnerShowcaseRow[]; keys: PartnerKeyRow[]; people: PartnerPersonRow[] | null };

async function namesOf(ids: string[]): Promise<Map<string, string>> {
  const unique = [...new Set(ids)];
  if (!unique.length) return new Map();
  const { data } = await db().from("profiles").select("id, name").in("id", unique);
  return new Map((data ?? []).map((r) => [r.id as string, String(r.name ?? "")]));
}

/** The Partner's page for the actor (who carries the Partner's id when Partners are hosted). Refused as the core refuses: no role,
 * a suspended Partner, Showcases off. */
export async function partnerPage(actor: ShowcaseServiceActor): Promise<PartnerPage> {
  const partner = await myPartner(actor);
  const [records, keys, peopleRaw, isAdmin] = await Promise.all([
    listShowcases(actor),
    // Only the link's own session is shown an empty list; a real key is still refused.
    actor.viaSession ? [] : listShowcaseKeys(actor),
    listPartnerPeople(actor).catch((e) => { if (e instanceof ShowcaseRefused) return null; throw e; }),
    holdsPartnerAdminRole(actor),
  ]);
  const names = await namesOf([...keys.map((k) => k.personId), ...(peopleRaw ?? []).map((p) => p.personId)]);
  const now = Date.now();
  return {
    partner,
    isAdmin,
    showcases: records.map((r) => ({ name: r.name, state: r.state, expiresAt: r.expiresAt, daysLeft: Math.max(0, Math.ceil((new Date(r.expiresAt).getTime() - now) / DAY_MS)), warning: r.warning, attention: r.attention })),
    keys: keys.map((k) => ({ id: k.id, name: k.name, prefix: k.prefix, scopes: k.scopes, limited: k.showcase !== null, person: names.get(k.personId) ?? "", mine: k.personId === actor.personId, expiresAt: k.expiresAt, revoked: k.revoked, lastUsedAt: k.lastUsedAt })),
    people: peopleRaw && peopleRaw.map((p) => ({ name: names.get(p.personId) ?? "", role: p.role })),
  };
}

/** An Access Word as the screen lists it: its label, lookup tag and last use; never the word. */
export type PartnerWordRow = { id: string; label: string; lookupTag: string | null; person: string; expiresAt: string; revoked: boolean; lastUsedAt: string | null; uses: number };
/** What a Showcase's visits add up to, and the latest few. */
export type PartnerVisitSummary = { total: number; lastOpenedAt: string | null; byDevice: Record<string, number>; areas: Record<string, number>; latest: { label: string; openedAt: string; startedAs: string; device: string; minutes: number }[] };
/** The Access Words and the visit counts of one Showcase of the Partner. */
export type PartnerShowcaseDetail = { words: PartnerWordRow[]; visits: PartnerVisitSummary };

/** The Access Words and visits of one Showcase of the actor's Partner; another Partner's, or none, is ShowcaseNotFound. */
export async function partnerShowcaseDetail(actor: ShowcaseServiceActor, name: string): Promise<PartnerShowcaseDetail> {
  const [words, rows] = await Promise.all([listPartnerWords(actor, name), partnerVisits(actor, name)]);
  const byDevice: Record<string, number> = {};
  const areas: Record<string, number> = {};
  for (const r of rows) {
    byDevice[r.device] = (byDevice[r.device] ?? 0) + 1;
    for (const [a, n] of Object.entries(r.areas)) areas[a] = (areas[a] ?? 0) + Number(n || 0);
  }
  return {
    words: words.map((w) => ({ id: w.id, label: w.label, lookupTag: w.lookupTag, person: w.person, expiresAt: w.expiresAt, revoked: w.revoked, lastUsedAt: w.lastUsedAt, uses: w.uses })),
    visits: { total: rows.length, lastOpenedAt: rows[0]?.openedAt ?? null, byDevice, areas, latest: rows.slice(0, 10).map((r) => ({ label: r.label, openedAt: r.openedAt, startedAs: r.startedAs, device: r.device, minutes: Math.round(r.durationSeconds / 60) })) },
  };
}
