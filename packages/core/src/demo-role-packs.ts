// The demo's roles and their Packs (#2162; GLOSSARY: Demo Mode, Pack, Share, Home Dashboard): after a reset each
// person of the made-up company has the Pack of their job in the demo Workspace, with its Metrics and made-up values,
// its Dashboard to open on and its Deck, made from the bundled Pack file so the demo stays in step with the Pack. Each
// Deck gets a Deck Design of its own, so the demo shows more than the two the Packs name (#2249).
// Only ever the demo Workspace, only from the reset (seedingDemo). Visitors still install nothing: installPack and its
// refusal in the demo are untouched, and the seed calls the database's install step itself.
// Visibility: every Share is written here by name. The Guest is named nowhere, so she sees what she saw before.
import { storedChoice } from "./metric-choices";
import type { DeckDesign } from "@ziffr/pack/deck-description";
import type { Actor } from "./actor";
import { targetFor } from "./compare";
import { createDashboardFromTemplate } from "./dashboard-templates";
import { db, seedingDemo } from "./db";
import { readDeck } from "./deck-read";
import { makeDeckFromTemplate, saveMadeDeck } from "./deck-write";
import { DEMO_DECK_ANSWERS, type Standing } from "./demo-deck-answers";
import { bundledPacks, INCLUDED } from "./included-packs";
import { JANUARY } from "./periods";
import { latestOfEach } from "./display-periods";
import { itemKeys, keptManifest, storedItems } from "./packs";
import { withSlugs } from "./pack-setup-build";
import { completePeriods } from "./snapshot-periods";
import { entryTotal } from "./pack-setup-totals";
import { firstValueMark } from "./total-rules";
import { readTags } from "./tag-rows";
import { DEMO_WORKSPACE_ID } from "./team";
import { workspaceToday } from "./workspace-clock";

/** One role of the demo: whose it is, who else works in it, and which parts of which Pack it gets, and its Deck's design. */
type Role = { pack: string; lead: string; tag: string; also?: string[]; dashboard?: string; deck: string; design: DeckDesign };

/** The roles in the order they are seeded: a number two Packs share belongs to the Pack that comes first. */
export const DEMO_ROLES: readonly Role[] = [
  { pack: "ziffr/finance", tag: "finance", lead: "mia", dashboard: "finance-monthly", deck: "month-end-report", design: "kicker" },
  { pack: "ziffr/people", tag: "operations", lead: "priya", dashboard: "people-monthly", deck: "monthly-people-report", design: "editorial" },
  { pack: "ziffr/board-meeting", tag: "board", lead: "sara", deck: "board-meeting-slides", design: "band" },
  { pack: "ziffr/sales", tag: "sales", lead: "anna", dashboard: "sales-monthly", deck: "monthly-sales-review", design: "big-number" },
  { pack: "ziffr/sales-forecast", tag: "sales", lead: "anna", dashboard: "forecast-weekly", deck: "forecast-meeting-slides", design: "takeaway-bar" },
  { pack: "ziffr/fulfilment", tag: "operations", lead: "ben", dashboard: "operations-weekly", deck: "weekly-operations-review", design: "column" },
  { pack: "ziffr/customer-support", tag: "customers", lead: "tom", also: ["lena", "jonas"], dashboard: "support-weekly", deck: "weekly-service-review", design: "open" },
];

/** A Pack's number the demo has already, by `pack/key`: the Pack's Dashboard and Deck draw the demo's own Metric. */
const HAVE: Record<string, string> = {
  "ziffr/finance/revenue": "revenue",
  "ziffr/board-meeting/revenue": "revenue",
  "ziffr/finance/gross-margin": "gross-margin",
  "ziffr/fulfilment/orders-shipped": "orders-shipped-weekly",
  "ziffr/customer-support/tickets-opened": "support-tickets-weekly",
};

/** Made-up history by Pack key: where the number is today, how much it moved over the history (as a share), how much
 * it wobbles (as a share). A key that is not here has no values of its own (it is calculated). */
const VALUES: Record<string, [now: number, trend: number, wobble: number]> = {
  cogs: [61000, 0.2, 0.05], "operating-costs": [46000, 0.12, 0.04], cash: [212000, 0.35, 0.05], "open-invoices": [38000, 0.1, 0.15],
  "overdue-invoices": [7400, -0.3, 0.2], headcount: [27, 0.35, 0], hires: [2, 0, 0.6], leavers: [1, 0, 0.6], "open-roles": [4, 0, 0.35],
  "time-to-hire": [38, -0.2, 0.1], "absence-rate": [3.4, 0, 0.18], engagement: [74, 0.08, 0.03], runway: [15, 0.2, 0.05],
  "new-leads": [136, 0.3, 0.07], "qualified-leads": [64, 0.3, 0.1], "deals-won": [18, 0.3, 0.18], "deals-lost": [27, 0, 0.15], "won-value": [86000, 0.35, 0.14],
  "pipeline-value": [340000, 0.25, 0.08], "sales-cycle": [34, -0.18, 0.08],
  commit: [124000, 0.1, 0.04], "best-case": [124000, 0.1, 0.04], "closed-quarter": [124000, 0.1, 0.04], pipeline: [124000, 0.1, 0.04],
  "on-time": [95.6, 0.04, 0.015], backlog: [118, -0.3, 0.14], "stock-value": [184000, 0.1, 0.05], "stock-outs": [3, -0.3, 0.5],
  output: [2150, 0.15, 0.07], "defect-rate": [1.6, -0.25, 0.15], downtime: [6, -0.2, 0.35],
  "tickets-closed": [210, 0, 0], "open-tickets": [92, -0.2, 0.08], "old-tickets": [8, -0.3, 0.3], "first-response": [3.2, -0.3, 0.14],
  "resolution-time": [19, -0.2, 0.12], csat: [89, 0.05, 0.025], "reopen-rate": [4.1, -0.2, 0.18],
};

/** Numbers the demo keeps a plan for: each past period's Target is where the trend of the made-up history stood. */
const PLANNED = new Set(["cash", "won-value"]);

/** Targets the demo adds where the Pack names none, the same for every period. */
const LIMITS: Partial<Record<string, { target_max: number }>> = { "open-tickets": { target_max: 110 }, "first-response": { target_max: 4 }, "time-to-hire": { target_max: 40 } };

/** The plan of a planned number, one Target for each period its history has. */
function plan(key: string, period: Rhythm, today: string) {
  const [now, trend] = VALUES[key];
  const periods = completePeriods(period, today, HISTORY[period], JANUARY).reverse();
  return periods.map((p, i) => ({ start: p.start, value: Math.round((now * (1 - trend * (1 - i / Math.max(1, periods.length - 1)))) / 1000) * 1000 }));
}

/** The regions the forecast Pack's per-salesperson numbers are kept for, with each one's quota of the quarter and its
 * share of the team's commit. Together about three months of the Sales Pack's closed-won value. */
const REGIONS = [{ name: "North", quota: 140000, share: 1.05 }, { name: "South", quota: 130000, share: 0.95 }];

/** The demo's own weekly numbers, and what they were in the weeks after the story's last one (16 Nov 2026): without
 * them "Weekly numbers" and the Packs' charts would end weeks apart. As in the history, refunds follow the tickets of the
 * week before (the story's peak among them) and trial sign-ups follow the new leads. */
const SINCE_THE_STORY: Record<string, number[]> = {
  "orders-shipped-weekly": [428, 441, 452], "support-tickets-weekly": [232, 214, 206],
  "refunds-weekly": [3260, 2380, 2170], "new-leads-weekly": [31, 35, 32],
  "cancellations-weekly": [33, 30, 32], "trial-signups-weekly": [139, 151, 146],
};

/** How many complete periods of history each rhythm gets: about two years. */
const HISTORY = { month: 24, week: 60, quarter: 8 } as const;

/** A wobble between -1 and 1 that is the same at every reset for the same Metric and period. */
const wobble = (slug: string, i: number) => {
  let h = i + 1;
  for (const c of slug) h = (Math.imul(h, 31) + c.charCodeAt(0)) | 0;
  const x = Math.sin(h) * 10000;
  return (x - Math.floor(x)) * 2 - 1;
};

type Entry = ReturnType<typeof storedItems>["catalog"][number];
type Rhythm = keyof typeof HISTORY;

/** A Goal's check-ins (GLOSSARY: Rating, Check-in), oldest first, ending with the last complete period: mostly the second best
 * step, now and then the one above or below it. A step without a number ("Not applicable") is never picked. */
function checkIns(slug: string, scale: { value: number | null }[], period: Rhythm, today: string): { start: string; value: number }[] {
  const steps = scale.flatMap((s) => (s.value === null ? [] : [s.value])).sort((a, b) => b - a);
  return completePeriods(period, today, 12, JANUARY).reverse().map((p, i) => {
    const w = wobble(slug, i);
    return { start: p.start, value: steps[w > 0.4 ? 0 : w < -0.7 ? 2 : 1] ?? steps[0] };
  });
}

/** The values of one Metric, oldest first, ending with the last complete period before `today`. */
function history(slug: string, key: string, period: Rhythm, decimals: number, today: string): { start: string; value: number }[] {
  // Won value is the deals won at about 4,800 each, so the average deal size stays believable.
  if (key === "won-value") {
    return history("deals-won", "deals-won", period, 0, today).map((v, i) => ({ start: v.start, value: Math.round(v.value * 4800 * (1 + 0.07 * wobble(slug, i))) }));
  }
  const [now, trend, shake] = VALUES[key];
  const periods = completePeriods(period, today, HISTORY[period], JANUARY).reverse();
  return periods.map((p, i) => ({
    start: p.start,
    value: Number(Math.max(0, now * (1 - trend * (1 - i / Math.max(1, periods.length - 1))) * (1 + shake * wobble(slug, i))).toFixed(decimals)),
  }));
}

/** One region's weekly forecast figure. All four come from the same commit, so closed grows through the quarter and
 * stays under the commit, the best case stays above it, and the pipeline is about three times what is still missing. */
function forecast(region: (typeof REGIONS)[number], key: string, today: string) {
  return history(`commit-${region.name}`, "commit", "week", 0, today).map(({ start, value }, i) => {
    const commit = value * region.share;
    const day = new Date(`${start}T00:00:00Z`);
    const quarter = Date.UTC(day.getUTCFullYear(), day.getUTCMonth() - (day.getUTCMonth() % 3), 1);
    const week = Math.min(13, Math.max(1, Math.floor((day.getTime() - quarter) / 604_800_000) + 1));
    const closed = commit * 0.94 * (week / 13);
    const of: Record<string, number> = { commit, "best-case": commit * 1.17, "closed-quarter": closed, pipeline: (region.quota - closed) * (3.3 + 0.35 * wobble(`pipeline-${region.name}`, i)) };
    return { start, value: Math.round(of[key]) };
  });
}

/** Tickets closed and open, week by week from the demo's own tickets opened: open is last week's open plus opened less
 * closed, so a peak leaves a backlog that the team works off in the weeks after. */
function tickets(opened: { start: string; value: number }[], today: string) {
  const level = new Map(history("open-tickets", "open-tickets", "week", 0, today).map((v) => [v.start, v.value]));
  const out = { "tickets-closed": [] as { start: string; value: number }[], "open-tickets": [] as { start: string; value: number }[] };
  let open: number | undefined;
  for (const { start, value } of opened) {
    const usual = level.get(start);
    if (usual === undefined) continue;
    open ??= usual;
    // The team closes about 250 a week at most, besides what it works off.
    const closed = Math.max(0, Math.round(Math.min(value, 250) + (open - usual) * 0.6));
    open += value - closed;
    out["tickets-closed"].push({ start, value: closed });
    out["open-tickets"].push({ start, value: open });
  }
  return out;
}

/** Records the demo's own weekly numbers up to the last complete week, and returns the tickets opened. */
async function bringUpToDate(today: string) {
  const weeks = completePeriods("week", today, HISTORY.week, JANUARY).map((p) => p.start).reverse();
  let opened: { start: string; value: number }[] = [];
  for (const [slug, since] of Object.entries(SINCE_THE_STORY)) {
    const { data: metric } = await db().from("metrics").select("id").eq("workspace_id", DEMO_WORKSPACE_ID).eq("slug", slug).single().throwOnError();
    const id = Number(metric!.id);
    const { data } = await db().from("observations").select("period_start, value, submitter_id, source").eq("workspace_id", DEMO_WORKSPACE_ID).eq("metric_id", id).gte("period_start", weeks[0]).order("period_start").throwOnError();
    const rows = (data ?? []).map((o) => ({ start: String(o.period_start), value: Number(o.value) }));
    const last = data?.at(-1);
    if (!last) throw new Error(`The demo has no values of ${slug}`);
    const missing = weeks.filter((w) => w > String(last.period_start)).map((start, i) => ({ start, value: since[i] ?? Math.round(since.at(-1)! * (1 + 0.03 * wobble(slug, i))) }));
    if (missing.length) {
      const at = (start: string, days: number) => new Date(Math.min(Date.parse(`${start}T10:00:00Z`) + days * 86_400_000, Date.now())).toISOString();
      await db().from("observations").insert(missing.map((v) => ({ workspace_id: DEMO_WORKSPACE_ID, metric_id: id, period_start: v.start, value: v.value, submitter_id: last.submitter_id, source: last.source, created_at: at(v.start, 7) }))).throwOnError();
      await db().from("period_states").upsert(missing.map((v) => ({ workspace_id: DEMO_WORKSPACE_ID, metric_id: id, period_start: v.start, state: "locked", updated_at: at(v.start, 9) })), { onConflict: "metric_id,period_start", ignoreDuplicates: true }).throwOnError();
    }
    if (slug === "support-tickets-weekly") opened = [...rows, ...missing];
  }
  return opened;
}

/** Seeds the roles' Packs into the demo Workspace; part of the reset, so it may write the demo. */
export function seedDemoRolePacks(today?: string): Promise<void> {
  return seedingDemo(async () => seed(today ?? (await workspaceToday(DEMO_WORKSPACE_ID))));
}

async function seed(today: string): Promise<void> {
  const demo = DEMO_WORKSPACE_ID;
  const actorOf = (personId: string): Actor => ({ personId, workspaceId: demo, role: personId === "sara" ? "owner" : personId === "ben" ? "admin" : "member" });
  // demo_reset empties what it knows; an install of the last reset would refuse the same Pack again.
  await db().from("pack_installs").delete().eq("workspace_id", demo).throwOnError();
  const { data: catalog } = await db().from("catalog_metrics").select("name").eq("workspace_id", demo).throwOnError();
  const catalogued = new Set((catalog ?? []).map((c) => String(c.name).toLowerCase()));
  const { data: existing } = await db().from("metrics").select("id, slug, name").eq("workspace_id", demo).throwOnError();
  const bySlug = new Map((existing ?? []).map((m) => [String(m.slug), Number(m.id)]));
  // The numbers this seed made, by name: Cash balance and Headcount are in two Packs and are one Metric each.
  const byName = new Map<string, { id: number; slug: string }>();
  // The Tags the SQL seed made; a role's new Metrics carry one of them.
  const tagIds = new Map((await readTags(demo)).map((t) => [t.name, t.id]));
  const shares: { object_type: "metric" | "dashboard" | "deck"; object_id: number; user_id: string }[] = [];
  const homes = new Map<string, number>();
  const madeDashboards: number[] = [];
  const madeDecks: number[] = [];
  const support = tickets(await bringUpToDate(today), today);

  for (const role of DEMO_ROLES) {
    const bundled = bundledPacks().get(role.pack);
    if (!bundled) throw new Error(`No Pack ${role.pack}`);
    const { pack } = bundled;
    const stored = storedItems(pack);
    const people = [role.lead, ...(role.also ?? [])];
    // A Metric Catalog has one entry per name: a number an earlier Pack (or the demo) listed stays that one.
    const entries = stored.catalog.filter((c) => !catalogued.has(c.name.toLowerCase()));
    entries.forEach((c) => catalogued.add(c.name.toLowerCase()));
    const { data: install } = await db().rpc("install_pack", {
      p_workspace: demo,
      p_by: role.lead,
      p_install: { pack_id: pack.id, version: pack.version, license: pack.license, source: INCLUDED.source, signed: INCLUDED.signed, manifest: keptManifest(pack, INCLUDED, stored), item_keys: itemKeys(stored) },
      p_catalog: entries,
      p_templates: stored.templates,
      p_designs: stored.views,
      p_themes: stored.themes,
    }).throwOnError();

    const ids = new Map<string, number[]>();
    const slugs = new Map<string, string>();
    const calculated: { id: number; formula: string }[] = [];

    const make = async (entry: Entry, name: string, slug: string, own?: { start: string; value: number }[]) => {
      // A Total takes no values: it is marked as the core marks one, and its list is written below.
      const total = entryTotal(entry);
      const formula = total ? "{-}" : entry.formula;
      const period = entry.period as Rhythm;
      const { data } = await db().from("metrics").insert({
        workspace_id: demo, owner_id: role.lead, slug, name,
        // Every demo Metric says what it is and where it belongs.
        description: `${entry.description} Northwind Goods keeps this every ${period} as part of the ${pack.name} Pack. The figures in this demo are made up.`, unit: entry.unit, unit_position: entry.unit_position,
        format: entry.format, decimals: entry.decimals, period, ...storedChoice(formula ? "reject" : entry.submission_rule), polarity: entry.polarity,
        target_min: entry.target_min, target_max: entry.target_max, ...LIMITS[entry.key], sources: formula ? [] : ["web_form"], aggregation: entry.aggregation,
        ...(total ? { formula, total_targets: total.targets, inputs_checked: true } : {}),
        calculation_note: "calculation_note" in entry ? entry.calculation_note : null,
        // A Goal is a Rating: without its kind and Scale its Goal tile would be refused.
        ...(entry.kind === "rating" ? { kind: "rating", scale: entry.scale } : {}),
      }).select("id").single().throwOnError();
      const id = Number(data!.id);
      const tag = tagIds.get(role.tag);
      if (tag) await db().from("metric_tags").insert({ workspace_id: demo, metric_id: id, tag_id: tag }).throwOnError();
      if (total) {
        // The seed writes the list itself: createTotal refuses the demo to everyone, and that stays so.
        const first = firstValueMark(period, JANUARY);
        await db().from("total_parts").insert((ids.get(total.of!) ?? []).map((part) => ({ total_id: id, part_id: part, workspace_id: demo, first_period: first }))).throwOnError();
      } else if (!formula && (VALUES[entry.key] || entry.kind === "rating")) {
        const rows = (own ?? support[entry.key as keyof typeof support] ?? (entry.kind === "rating" ? checkIns(slug, entry.scale ?? [], period, today) : history(slug, entry.key, period, entry.decimals, today))).map((v) => {
          const sent = new Date(`${v.start}T09:00:00Z`);
          sent.setUTCDate(sent.getUTCDate() + (period === "week" ? 7 : period === "month" ? 32 : 93));
          return { workspace_id: demo, metric_id: id, period_start: v.start, value: v.value, submitter_id: role.lead, source: "web_form", created_at: new Date(Math.min(sent.getTime(), Date.now())).toISOString() };
        });
        await db().from("observations").insert(rows).throwOnError();
        if (PLANNED.has(entry.key)) {
          await db().from("series_values").insert(plan(entry.key, period, today).map((v) => ({ workspace_id: demo, metric_id: id, kind: "target", period_start: v.start, value: v.value }))).throwOnError();
        }
      }
      return id;
    };

    for (const entry of stored.catalog) {
      const have = HAVE[`${pack.id}/${entry.key}`];
      const made = byName.get(entry.name.toLowerCase());
      if (have) {
        const id = bySlug.get(have);
        if (!id) throw new Error(`The demo has no Metric ${have}`);
        ids.set(entry.key, [id]);
        slugs.set(entry.key, have);
      } else if (pack.id === "ziffr/sales-forecast" && ["commit", "best-case", "closed-quarter", "pipeline"].includes(entry.key)) {
        // One per region; before the look-up by name, because the Sales Pack has a monthly Pipeline value of its own.
        const lines: number[] = [];
        for (const region of REGIONS) lines.push(await make(entry, `${entry.name}, ${region.name}`, `${entry.key}-${region.name.toLowerCase()}`, forecast(region, entry.key, today)));
        ids.set(entry.key, lines);
      } else if (made) {
        ids.set(entry.key, [made.id]);
        slugs.set(entry.key, made.slug);
      } else {
        const slug = bySlug.has(entry.key) ? `${pack.id.split("/")[1]}-${entry.key}` : entry.key;
        const id = await make(entry, entry.name, slug);
        bySlug.set(slug, id);
        byName.set(entry.name.toLowerCase(), { id, slug });
        ids.set(entry.key, [id]);
        slugs.set(entry.key, slug);
        if (entry.formula) calculated.push({ id, formula: entry.formula });
      }
    }
    // Formulas last, when every input has its slug (a Pack's formula names its own keys).
    for (const c of calculated) {
      await db().from("metrics").update({ formula: withSlugs(c.formula, (key) => slugs.get(key) ?? key) }).eq("id", c.id).eq("workspace_id", demo).throwOnError();
    }
    // The forecast's quota is each region's Target Series; the team's is theirs added up.
    if (pack.id === "ziffr/sales-forecast") {
      const weeks = completePeriods("week", today, HISTORY.week, JANUARY).map((p) => p.start);
      const targets = (ids.get("commit") ?? []).flatMap((metric_id, i) => weeks.map((start) => ({ workspace_id: demo, metric_id, kind: "target", period_start: start, value: REGIONS[i].quota })));
      await db().from("series_values").insert(targets).throwOnError();
    }

    for (const metric of [...ids.values()].flat()) for (const person of new Set([...people, "sara"])) shares.push({ object_type: "metric", object_id: metric, user_id: person });

    const { data: templates } = await db().from("team_templates").select("id, kind, pack_key, name").eq("workspace_id", demo).eq("pack_install_id", Number(install)).throwOnError();
    const template = (kind: "dashboard" | "deck", key: string) => {
      const row = (templates ?? []).find((t) => t.kind === kind && t.pack_key === key);
      if (!row) throw new Error(`The Pack ${pack.id} has no ${kind} ${key}`);
      return row;
    };
    const fills = (kind: "dashboard" | "deck", key: string) => {
      const file = (kind === "dashboard" ? pack.contents.dashboards : pack.contents.decks)?.find((x) => x.key === key)?.template;
      return ((file as { slots?: { suggests?: string }[] } | undefined)?.slots ?? []).map((s) => ids.get(s.suggests ?? "") ?? []);
    };
    // Shares first: the Dashboard and the Deck are made as their owner, who must see every Metric on them.
    await writeShares(shares.splice(0));

    const lead = actorOf(role.lead);
    // Visitors start as Sara, the Founder: every role's Dashboard and Deck is shared with her, so it is seen without switching.
    const readers = [...(role.also ?? []), ...(role.lead === "sara" ? [] : ["sara"])];
    if (role.dashboard) {
      const t = template("dashboard", role.dashboard);
      const id = await createDashboardFromTemplate(lead, { template: Number(t.id), name: "", fills: fills("dashboard", role.dashboard) });
      madeDashboards.push(id);
      for (const person of people) if (!homes.has(person)) homes.set(person, id);
      await writeShares(readers.map((user_id) => ({ object_type: "dashboard" as const, object_id: id, user_id })));
    }
    const t = template("deck", role.deck);
    const input = { template: Number(t.id), name: "", fills: fills("deck", role.deck) };
    const deck = (await makeDeckFromTemplate(lead, input)).id;
    // Only the design: the Theme, colours and slides stay the Pack's.
    await saveMadeDeck(lead, deck, { design: role.design });
    madeDecks.push(deck);
    await answer(lead, deck, role.deck);
    await writeShares(readers.map((user_id) => ({ object_type: "deck" as const, object_id: deck, user_id })));
  }

  await shareOverview(homes);
  for (const [person, dashboard] of homes) {
    await db().from("memberships").update({ home_dashboard_id: dashboard }).eq("workspace_id", demo).eq("user_id", person).throwOnError();
  }
  // Seeded content counts as made when the Generation began: only then does the reset keep its ids, so a page open on a
  // Dashboard or Deck follows it to the new one (demo_previous_ids). Everything here was made after that moment.
  const { data: state } = await db().from("demo_state").select("reset_at").maybeSingle().throwOnError();
  if (state?.reset_at) {
    for (const [table, ids] of [["dashboards", madeDashboards], ["decks", madeDecks]] as const) {
      await db().from(table).update({ created_at: state.reset_at }).eq("workspace_id", demo).in("id", ids).throwOnError();
    }
  }
  // The Board meeting deck takes the place of the plain deck the SQL seed makes (which stays where only SQL seeds).
  await db().from("decks").delete().eq("workspace_id", demo).like("name", "Board update, %").throwOnError();
}

/** Writes the made-up answers under every question of a role's Deck, as its owner would (#2253). */
async function answer(lead: Actor, deck: number, key: string): Promise<void> {
  const read = await readDeck(lead, deck);
  const metrics = new Map(read.data.metrics.map((m) => [m.slug, m]));
  const newest = (slug: string) => {
    const metric = metrics.get(slug);
    if (!metric) throw new Error(`The Deck ${key} does not show ${slug}`);
    return { metric, points: latestOfEach(read.data.series[slug] ?? []).slice(-2) };
  };
  const standing: Standing = {
    rose: (slug) => {
      const [before, last] = newest(slug).points;
      return !!last && last.value >= before.value;
    },
    under: (slug) => {
      const { metric, points } = newest(slug);
      const last = points.at(-1);
      const target = last && targetFor(metric, last.period, read.data.targets[metric.id]).min;
      return !!last && target != null && last.value < Number(target);
    },
  };
  const slides = read.deck.description.slides.filter((s) => s.answers.length).map((s) => ({
    id: s.id,
    answers: s.answers.map(({ question }) => {
      const say = DEMO_DECK_ANSWERS[key]?.[question];
      // A Pack that asks something new keeps its empty box; the test of this seed names it.
      return { question, text: typeof say === "function" ? say(standing) : (say ?? "") };
    }),
  }));
  await saveMadeDeck(lead, deck, { slides });
}

/** Writes viewer Shares in the demo; one already there (also with a higher role) stays as it is. */
async function writeShares(shares: { object_type: "metric" | "dashboard" | "deck"; object_id: number; user_id: string }[]): Promise<void> {
  if (!shares.length) return;
  const rows = shares.map((s) => ({ ...s, workspace_id: DEMO_WORKSPACE_ID, role: "viewer" }));
  await db().from("shares").upsert(rows, { onConflict: "object_type,object_id,user_id", ignoreDuplicates: true }).throwOnError();
}

/** The company overview (Monthly overview) with its numbers, for everyone of the company, who opens on it unless their
 * role has a Dashboard. The Guest is not among them: her Shares are the SQL seed's, unchanged. */
async function shareOverview(homes: Map<string, number>): Promise<void> {
  const { data: dash } = await db().from("dashboards").select("id").eq("workspace_id", DEMO_WORKSPACE_ID).eq("name", "Monthly overview").maybeSingle().throwOnError();
  if (!dash) throw new Error("The demo has no Monthly overview");
  const { data: members } = await db().from("memberships").select("user_id").eq("workspace_id", DEMO_WORKSPACE_ID).neq("role", "guest").throwOnError();
  const { data: metrics } = await db().from("metrics").select("id").eq("workspace_id", DEMO_WORKSPACE_ID).in("slug", ["revenue", "cost", "margin", "support-tickets"]).throwOnError();
  const people = (members ?? []).map((m) => String(m.user_id)).filter((p) => p !== "sara");
  await writeShares(people.flatMap((user_id) => [
    { object_type: "dashboard" as const, object_id: Number(dash.id), user_id },
    ...(metrics ?? []).map((m) => ({ object_type: "metric" as const, object_id: Number(m.id), user_id })),
  ]));
  if (!homes.has("sara")) homes.set("sara", Number(dash.id));
}
