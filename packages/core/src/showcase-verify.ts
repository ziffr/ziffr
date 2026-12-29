// Reading a live Showcase back and comparing it with its file (GLOSSARY: Showcase, Showcase File; spec 0098, ticket "showcase
// verify"). Two sides are built, then showcase-verify-compare.ts compares them: what the file says (compiled again, exactly as the
// Runner compiles it) and what is stored. Read-only: nothing here writes. What a made-up person sees is read through the core's own
// functions as that person (visibleMetricIds, visibleDashboards); what no person can see (Shares as rows, Offers, Themes, the
// Organisation) is read with the service role. The caller has checked who may (the Runner's `verifyShowcase`).
import { expectedOutside } from "./allowed-range";
import { isCalculatedOverOffered, type ExpandedShowcase } from "@ziffr/showcase";
import { getGroups, visibleDashboards, visibleDecks, visibleMetricIds } from "./access";
import { db } from "./db";
import { compareShowcase, type NotCompared, type SideDashboard, type SideDeck, type SideMetric, type SideOffer, type SideShare, type SideShowcase, type SideWorking, type SideWorkspace, type VerifyReport } from "./showcase-verify-compare";
import { compileWorkspace, type CompileContext, type CompiledWorkspace } from "./showcase-compile";
import { otherNamesFrom } from "./other-names";
import { openRows } from "./sealed-columns";
import { openWorkflowRows } from "./workflow-rows";
import { readLinks, readTags } from "./tag-rows";
import { allRows, getMetrics, mustRead, openObservations } from "./workspace-data";
import { bundledPacks } from "./included-packs";
import { storedItems } from "./packs";

type Row = Record<string, unknown>;

/** A read of the database that must work: a failed read is an error here, never "nothing there". */
async function read<T>(p: PromiseLike<{ data: T | null; error: { message: string } | null }>, what: string): Promise<T> {
  const { data, error } = await p;
  if (error) throw new Error(`${what} could not be read.`);
  return (data ?? []) as T;
}

/** The address a made-up person is stored under in this Showcase (the Runner puts the Showcase's id in front of `.invalid`). */
const storedEmail = (showcase: string, email: string): string => (/\.invalid$/i.test(email) ? email.replace(/\.invalid$/i, `.${showcase}.invalid`) : email).toLowerCase();

/** A Workflow step as the comparison reads it: what the file states, people by address. */
function stepWords(s: Record<string, unknown>, addr: (id: string) => string): Record<string, unknown> {
  switch (s.type) {
    case "remind": return { type: "remind", daysBefore: s.daysBefore };
    case "escalate": return { type: "escalate", to: s.to, daysAfter: s.daysAfter };
    case "check": return { type: "check", changePct: s.changePct, outsideTarget: s.outsideTarget === true };
    case "approve": return { type: "approve", approvers: ((s.approvers as string[]) ?? []).map(addr), values: s.values ?? "unusual" };
    case "publish": return { type: "publish", lock: s.lock === true };
    default: return { type: String(s.type) };
  }
}
const asMoment = (v: unknown): string | null => (v === null || v === undefined ? null : new Date(String(v)).toISOString());
const alertWords = (metric: string, by: string, kind: string, level: string | null, delivery: string) => `${metric} by ${by}: ${kind} ${level ?? ""} via ${delivery}`;

/** What the file says a Workspace holds besides its numbers (widening B). */
function expectedWorking(c: CompiledWorkspace, email: Map<string, string>, nameOf: Map<string, string>): SideWorking {
  const addr = (id: string) => email.get(id) ?? id;
  const metricName = (id: string) => nameOf.get(id) ?? id;
  const away = new Set<string>();
  const standIns = c.standIns.map((s) => {
    if (s.away) away.add(`${addr(s.submitter)} ${s.away.starts}..${s.away.ends}`);
    return `${metricName(s.metric)}: ${addr(s.submitter)} -> ${addr(s.standIn)}`;
  });
  return {
    workflows: c.workflows.map((w) => ({ name: w.name, dueWorkingDays: w.dueWorkingDays, steps: w.steps.map((s) => stepWords(s, addr)), asking: w.asking })),
    standIns, away: [...away],
    alerts: c.alerts.map((a) => alertWords(metricName(a.metric), a.by ? addr(a.by) : "workspace owner", a.condition.kind, a.condition.value ?? a.condition.share ?? null, a.delivery)),
    prompts: c.history.prompts.map((p) => ({ key: `${metricName(p.metric)}|${p.period}|${addr(p.person)}`, askedAt: asMoment(p.askedAt)!, answeredAt: asMoment(p.answeredAt), source: p.source, reminders: p.reminders.map((r) => `${r.state} ${asMoment(r.at)}`) })),
    approvals: c.history.approvals.map((a) => ({ key: `${metricName(a.metric)}|${a.period}`, approver: addr(a.approver), outcome: a.outcome, askedAt: asMoment(a.askedAt)!, decidedAt: asMoment(a.decidedAt) })),
    threads: c.history.threads.map((t) => ({ key: `${metricName(t.metric)}|${t.period}|${t.text}`, kind: t.kind, by: addr(t.by), to: addr(t.to), madeAt: asMoment(t.madeAt)!, dueOn: t.dueOn, replies: t.replies.map((r) => `${addr(r.by)}: ${r.text}`), done: t.done })),
    sentOut: 0,
  };
}

/** The range a Metric record of the file states, as the expected side: nothing when it states none, and nothing for a range the build leaves out
 * (a Total or Derived Metric takes none; one its own Target Series or Target Range lies outside of is not kept), as the import counts them. */
const rangeStated = (r: { allowedMin?: number; allowedMax?: number }, m: { formula: string | null; totalOf: string[] | null; targets: { value: number }[] }, targetRange: { targetMin?: number | null; targetMax?: number | null }): { allowedMin?: number | null; allowedMax?: number | null } => {
  if (r.allowedMin === undefined && r.allowedMax === undefined) return {};
  if (m.formula !== null || m.totalOf !== null) return {};
  // The core's own rule (spec 0107 decision 5): no Target Series value and no Target Range end lies outside the range.
  const range = { min: r.allowedMin ?? null, max: r.allowedMax ?? null };
  if (m.targets.some((t) => expectedOutside(range, t.value)) || expectedOutside(range, targetRange.targetMin) || expectedOutside(range, targetRange.targetMax)) return {};
  return { allowedMin: r.allowedMin ?? null, allowedMax: r.allowedMax ?? null };
};

/** The file's side of one Workspace, from what the Runner compiles. */
function expectedWorkspace(showcase: string, c: CompiledWorkspace, w: ExpandedShowcase["workspaces"][number], offered: (ref: string) => string): SideWorkspace {
  const email = new Map(c.people.map((p) => [p.id, storedEmail(showcase, p.email)] as const));
  const roleOf = new Map(c.people.map((p) => [p.id, p.role === "owner" ? "admin" : p.role] as const));
  const nameOf = new Map(c.metrics.map((m) => [m.id, m.name] as const));
  const metricRecord = new Map(c.records.flatMap((r) => (r.kind === "metric" ? [[r.id, r] as const] : [])));
  // The import never makes a Guest the owner of a Metric: the Runner's own person keeps it.
  const ownerEmail = (label: string | undefined): string | null => (label !== undefined && roleOf.get(label) !== "guest" ? email.get(label) ?? null : null);

  const facts = new Map<string, { recorded: Record<string, string>; submittedBy: Record<string, string>; enteredBy: Record<string, string> }>();
  for (const r of c.records) {
    if (r.kind !== "value") continue;
    const at = facts.get(r.metric) ?? { recorded: {}, submittedBy: {}, enteredBy: {} };
    facts.set(r.metric, at);
    if (r.recordedAt) at.recorded[r.period] = r.recordedAt.slice(0, 10);
    if (r.submittedBy) at.submittedBy[r.period] = r.submittedBy;
    if (r.enteredBy) at.enteredBy[r.period] = r.enteredBy;
  }
  const stated = (k: string, v: Record<string, string> | undefined) => (v && Object.keys(v).length ? { [k]: v } : {});

  const metrics: SideMetric[] = c.metrics.map((m) => {
    const f = metricRecord.get(m.id)!.metric as { decimals?: number; unitPosition?: string; targetMin?: number | null; targetMax?: number | null };
    return {
      name: m.name, unit: m.unit, format: m.format, decimals: f.decimals ?? null, unitPosition: f.unitPosition ?? null, period: m.period, polarity: m.polarity, aggregation: m.aggregation,
      formula: m.formula, targetMin: f.targetMin ?? null, targetMax: f.targetMax ?? null, owner: ownerEmail(metricRecord.get(m.id)!.owner), values: m.values,
      ...rangeStated(metricRecord.get(m.id)!, m, f),
      ...(m.sources.length ? { sources: Object.fromEntries(m.sources.map((s) => [s.period, s.source])) } : {}),
      ...(m.targets.length ? { targets: Object.fromEntries(m.targets.map((s) => [s.period, s.value])) } : {}),
      ...(m.projections.length ? { projections: Object.fromEntries(m.projections.map((s) => [s.period, s.value])) } : {}),
      ...(m.tags.length ? { tags: m.tags } : {}),
      ...(m.otherNames.length ? { otherNames: m.otherNames } : {}),
      ...stated("notes", Object.fromEntries(m.notes.map((n) => [n.period, n.words.trim()]))),
      ...stated("recorded", facts.get(m.id)?.recorded),
      ...stated("submittedBy", facts.get(m.id)?.submittedBy),
      ...stated("enteredBy", facts.get(m.id)?.enteredBy),
      ...(m.totalOf ? { parts: m.totalOf.map((p) => nameOf.get(p) ?? p) } : {}),
      ...(m.submitters.length ? { submitters: m.submitters.map((p) => email.get(p)!).filter(Boolean) } : {}),
      workflow: c.workflows.find((x) => x.id === c.metricWorkflows.find((y) => y.metric === m.id)?.workflow)?.name ?? null,
    };
  });

  const dashboards: SideDashboard[] = [];
  const dashboardNames: string[] = [];
  const dashboardOwner = (name: string): string | null => { const o = c.dashboards.find((d) => d.name === name)?.owner; return o ? email.get(o) ?? null : null; };
  c.records.forEach((r) => {
    if (r.kind !== "dashboard") return;
    dashboardNames.push(r.dashboard.name);
    // A dashboard of offered widgets is built by placing each widget (spec 0100 ticket 11): the file's own list is what it must hold,
    // an offered Metric read as "<workspace>/<its name>", as the live side names a Metric of another Workspace.
    const placed = c.dashboards.find((d) => d.name === r.dashboard.name && d.placed);
    if (placed) {
      const at = placed.widgets.map((wd, i) => ({ wd, i, p: placed.placed![i]! })).sort((a, b) => a.p.y - b.p.y || a.p.x - b.p.x || a.i - b.i);
      dashboards.push({ name: placed.name, owner: dashboardOwner(placed.name), widgets: at.map(({ wd }) => ({ view: wd.view, metrics: wd.metrics.map((m) => (m.includes("/") ? offered(m) : nameOf.get(m) ?? m)) })) });
      return;
    }
    const ordered = r.dashboard.widgets.map((wd, i) => ({ wd, i })).sort((a, b) => a.wd.y - b.wd.y || a.wd.x - b.wd.x || a.i - b.i);
    dashboards.push({ name: r.dashboard.name, owner: dashboardOwner(r.dashboard.name), widgets: ordered.map(({ wd }) => ({ view: wd.view, metrics: wd.slots.map((s) => nameOf.get(r.slots[s]![0]!) ?? r.slots[s]![0]!) })) });
  });
  const deckOwner = (i: number): string | null => { const o = c.decks[i]?.owner; return o ? email.get(o) ?? null : null; };
  const decks: SideDeck[] = c.records.flatMap((r) => (r.kind === "deck" ? [{ name: r.deck.name, slides: r.deck.slides.map((sl) => sl.shapes.flatMap((sh) => (sh.shape === "widget" ? [nameOf.get(r.slots[sh.slots[0]!]![0]!) ?? "?"] : []))) }] : [])).map((d, i) => ({ ...d, owner: deckOwner(i) }));
  const deckAt = new Map(c.records.flatMap((r) => (r.kind === "deck" ? [[r.id, r.deck.name] as const] : [])));
  // A dashboard's id in `shares` is its position in the file's list, as the compiler labels it.
  const dashboardAt = new Map(c.records.flatMap((r) => (r.kind === "dashboard" ? [[r.id, r.dashboard.name] as const] : [])));

  const shares: SideShare[] = [];
  const sharedWith = new Map<string, { metrics: Set<string>; dashboards: Set<string>; decks: Set<string> }>(c.people.map((p) => [email.get(p.id)!, { metrics: new Set(), dashboards: new Set(), decks: new Set() }]));
  const groupMembers = new Map(c.groups.map((g) => [g.name, g.members.map((m) => email.get(m)!)] as const));
  for (const s of c.shares) {
    const target = s.of;
    const of = s.of.kind === "metric" ? `metric:${nameOf.get(s.of.id) ?? s.of.id}` : s.of.kind === "deck" ? `deck:${deckAt.get(`deck-${s.of.index}`)}` : `dashboard:${dashboardAt.get(`dashboard-${s.of.index}`)}`;
    const people = s.with.kind === "person" ? [email.get(s.with.id)!] : groupMembers.get(s.with.id) ?? [];
    shares.push({ of, with: s.with.kind === "person" ? `person:${email.get(s.with.id)}` : `group:${s.with.id}`, role: s.role });
    for (const p of people) {
      const seen = sharedWith.get(p);
      if (!seen) continue;
      if (target.kind === "metric") seen.metrics.add(nameOf.get(target.id) ?? target.id);
      else if (target.kind === "deck") {
        const dn = deckAt.get(`deck-${target.index}`)!;
        seen.decks.add(dn);
        // A built deck's slides are laid out on its first opening, so until then sharing it shows its recipients no Metric
        // (the core reckons Metric access from the opened document): only the deck itself is seen.
      } else {
        const dname = dashboardAt.get(`dashboard-${target.index}`)!;
        seen.dashboards.add(dname);
        // A person who is shown a dashboard sees the own Metrics on it; an offered one is shown by its Offer, not read as visible here.
        for (const wd of dashboards.find((d) => d.name === dname)?.widgets ?? []) for (const m of wd.metrics) if (!m.includes("/")) seen.metrics.add(m);
      }
    }
  }
  const seen: SideWorkspace["seen"] = {};
  for (const p of c.people) {
    const e = email.get(p.id)!;
    const mine = new Set(sharedWith.get(e)!.metrics);
    // The owner sees a Metric, and so does a person it asks for values (a submitter).
    for (const m of metrics) if (m.owner === e || m.submitters?.includes(e)) mine.add(m.name);
    const mineDecks = new Set(sharedWith.get(e)!.decks);
    for (const d of decks) if (d.owner === e) mineDecks.add(d.name);
    const mineDashboards = new Set(sharedWith.get(e)!.dashboards);
    for (const d of dashboards) if (d.owner === e) mineDashboards.add(d.name);
    seen[e] = { metrics: [...mine], dashboards: [...mineDashboards], decks: [...mineDecks] };
  }

  return {
    slug: c.slug, name: w.name, timeZone: c.timeZone, yearStart: c.yearStart, acceptsOffers: w.acceptsOffers === true,
    people: c.people.map((p) => ({ email: email.get(p.id)!, name: p.name, role: roleOf.get(p.id)! })),
    groups: c.groups.map((g) => ({ name: g.name, members: g.members.map((m) => email.get(m)!) })),
    metrics, dashboards, decks, shares, seen,
    packs: c.packs.map((id) => {
      const b = bundledPacks().get(id), stored = b ? storedItems(b.pack) : null;
      return { pack: id, version: b?.pack.version ?? "?", source: "included", catalog: stored?.catalog.length ?? -1, templates: stored?.templates.length ?? -1 };
    }),
    feeds: c.feeds.map((f) => ({ name: f.name, metrics: f.metrics.map((m) => nameOf.get(m) ?? m).sort() })),
    theme: { name: c.theme.name, tokens: c.theme.tokens as Record<string, unknown>, logo: (c.theme.slides.logo as string | null) ?? null },
    working: expectedWorking(c, email, nameOf),
  };
}

/** What the file's side says about Offers: one for each Metric offered and each Workspace that takes it, when the Runner makes it
 * (the Metric's owner is one of the file's made-up people); and what is left out, for the "not compared" list. */
function expectedOffers(file: ExpandedShowcase, compiled: CompiledWorkspace[], sides: SideWorkspace[]): { offers: SideOffer[]; notMade: number } {
  const offers: SideOffer[] = [];
  let notMade = 0;
  const slugs = new Set(compiled.map((c) => c.slug));
  file.workspaces.forEach((w, i) => {
    const c = compiled[i]!, side = sides[i]!;
    for (const o of w.offers ?? []) {
      for (const id of o.metrics) {
        const m = side.metrics.find((x) => x.name === c.metrics.find((y) => y.id === id)?.name);
        if (!m) continue;
        for (const to of o.to) {
          if (!slugs.has(to)) continue;
          if (m.owner === null) notMade++;
          else offers.push({ source: c.slug, metric: m.name, target: to });
        }
      }
    }
  });
  return { offers, notMade };
}

/** The live side of Workflows, Stand-ins, Away, Alerts and history, read the way the core stores them (sealed columns opened). */
async function liveWorking(id: string, emailOf: Map<string, string>, metrics: { id: number; name: string }[]): Promise<SideWorking> {
  const addr = (p: unknown) => emailOf.get(String(p)) ?? "workspace owner";
  const name = (m: unknown) => metrics.find((x) => x.id === m)?.name ?? `#${m}`;
  const [flows, tokens, awayRows, alertRows, promptRows, deliveryRows, actionRows, messageRows] = await Promise.all([
    read<Row[]>(db().from("workflows").select("id, name, config").eq("workspace_id", id), "The Workflows").then((r) => openWorkflowRows(id, r)),
    read<Row[]>(db().from("tokens").select("metric_id, submitter_id, stand_in_id").eq("workspace_id", id).not("stand_in_id", "is", null).is("stands_in_for", null).range(0, 49999), "The Stand-ins"),
    read<Row[]>(db().from("away").select("user_id, starts, ends").in("user_id", [...emailOf.keys()]), "The Away dates"),
    read<Row[]>(db().from("alerts").select("*").eq("workspace_id", id), "The Alerts").then((r) => openRows("alerts", id, r)),
    read<Row[]>(db().from("prompts").select("*").eq("workspace_id", id).range(0, 49999), "The Prompts").then((r) => openRows("prompts", id, r)),
    read<Row[]>(db().from("deliveries").select("id, kind, prompt_id, status, mail_state, created_at").eq("workspace_id", id).range(0, 49999), "The Deliveries"),
    read<Row[]>(db().from("actions").select("*").eq("workspace_id", id).range(0, 49999), "The Actions").then((r) => openRows("actions", id, r)),
    read<Row[]>(db().from("thread_messages").select("*").eq("workspace_id", id).order("id").range(0, 49999), "The thread messages").then((r) => openRows("thread_messages", id, r)),
  ]);
  const config = (f: Row) => (f.config ?? {}) as { dueWorkingDays?: number; steps?: Record<string, unknown>[]; asking?: { hour?: number | null; days?: unknown } };
  const messagesOf = (actionId: unknown) => messageRows.filter((m) => m.action_id === actionId);
  return {
    workflows: flows.map((f) => ({ name: String(f.name), dueWorkingDays: Number(config(f).dueWorkingDays), steps: (config(f).steps ?? []).map((s) => stepWords(s, addr)), asking: config(f).asking ? { hour: config(f).asking!.hour ?? null, days: config(f).asking!.days } : null })),
    standIns: tokens.map((t) => `${name(t.metric_id)}: ${addr(t.submitter_id)} -> ${addr(t.stand_in_id)}`),
    away: awayRows.map((a) => `${addr(a.user_id)} ${String(a.starts).slice(0, 10)}..${String(a.ends).slice(0, 10)}`),
    alerts: alertRows.map((a) => alertWords(name(a.metric_id), addr(a.person_id), String(a.kind), (a.level as string | null) ?? null, String(a.delivery))),
    prompts: promptRows.map((p) => ({
      key: `${name(p.metric_id)}|${String(p.period_start).slice(0, 10)}|${addr(p.submitter_id)}`, askedAt: asMoment(p.sent_at)!, answeredAt: asMoment(p.answered_at), source: (p.answered_source as string | null) ?? null,
      reminders: deliveryRows.filter((d) => d.prompt_id === p.id && d.kind === "reminder").sort((a, b) => String(a.created_at).localeCompare(String(b.created_at))).map((d) => `${d.status === "sent" ? "sent" : "skipped"} ${asMoment(d.created_at)}`),
    })),
    approvals: actionRows.filter((a) => a.purpose === "approval").map((a) => ({ key: `${name(a.metric_id)}|${String(a.period_start).slice(0, 10)}`, approver: addr(a.assignee_id), outcome: a.status === "open" ? "waiting" : String(messagesOf(a.id).at(-1)?.body ?? "").startsWith("Approved") ? "approved" : "sent-back", askedAt: asMoment(a.created_at)!, decidedAt: a.status === "open" ? null : asMoment(a.updated_at) })),
    threads: actionRows.filter((a) => a.purpose === null || a.purpose === undefined).map((a) => ({ key: `${name(a.metric_id)}|${String(a.period_start).slice(0, 10)}|${a.question}`, kind: a.kind === "task" ? "todo" : "question", by: addr(a.asker_id), to: addr(a.assignee_id), madeAt: asMoment(a.created_at)!, dueOn: a.due_date ? String(a.due_date).slice(0, 10) : null, replies: messagesOf(a.id).map((m) => `${addr(m.author_id)}: ${m.body}`), done: a.status === "closed" })),
    sentOut: deliveryRows.filter((d) => d.mail_state !== "outbox").length,
  };
}

/** The live side of one stored Workspace. */
async function liveWorkspace(showcase: string, row: Row, expectedPeople: string[], foreign: Map<number, string>): Promise<SideWorkspace> {
  const id = row.id as string;
  const [profiles, memberships, groups, metrics, observations, dashboards, widgets, shares, themes, seriesRows, tagRows, tagLinks, tokenRows, deckRows, deckTemplates, installRows, feedRows, packTemplateRows, packCatalogRows] = await Promise.all([
    read<Row[]>(db().from("profiles").select("id, name, email").eq("made_up_in", id), "The people"),
    read<Row[]>(db().from("memberships").select("user_id, role").eq("workspace_id", id), "The people's roles"),
    getGroups(id, true),
    // A Metric calculated from offered numbers is the Runner's, not the import's: counted under "not compared", not here.
    getMetrics(id).then((ms) => ms.filter((m) => !m.uses_offered_inputs)),
    // With the sender's and enterer's names: only this comparison of a made-up Workspace keeps them (an Installation Admin's, or
    // the job service's, whose report stores some of the differences).
    allRows<Row>((from, to) => mustRead<Row>(db().from("observations").select("*").eq("workspace_id", id).order("id").range(from, to), "The values could not be read.")).then((rows) => openObservations(id, rows, true)),
    read<Row[]>(db().from("dashboards").select("id, name, owner_id").eq("workspace_id", id).order("id"), "The dashboards"),
    read<Row[]>(db().from("widgets").select("id, dashboard_id, template, metric_ids, x, y").eq("workspace_id", id).not("dashboard_id", "is", null).order("id"), "The widgets"),
    read<Row[]>(db().from("shares").select("object_type, object_id, user_id, group_id, role").eq("workspace_id", id), "The Shares"),
    read<Row[]>(db().from("themes").select("name, tokens, slides").eq("workspace_id", id).eq("is_default", true), "The Theme"),
    read<Row[]>(db().from("series_values").select("id, metric_id, kind, period_start, value, value_sealed").eq("workspace_id", id).range(0, 49999), "The targets and projections"),
    readTags(id),
    readLinks(id),
    read<Row[]>(db().from("tokens").select("metric_id, submitter_id").eq("workspace_id", id).range(0, 49999), "The submitters"),
    read<Row[]>(db().from("decks").select("id, name, owner_id, document").eq("workspace_id", id).order("id"), "The decks"),
    read<Row[]>(db().from("team_templates").select("id, body").eq("workspace_id", id).eq("kind", "deck"), "The Deck Templates"),
    read<Row[]>(db().from("pack_installs").select("id, pack_id, version, source").eq("workspace_id", id).order("id"), "The Pack installs"),
    read<Row[]>(db().from("feeds").select("person_id, name").eq("workspace_id", id).is("deleted_at", null).order("name"), "The Feeds"),
    read<Row[]>(db().from("team_templates").select("pack_install_id").eq("workspace_id", id).not("pack_install_id", "is", null), "The Pack templates"),
    read<Row[]>(db().from("catalog_metrics").select("pack_install_id").eq("workspace_id", id).not("pack_install_id", "is", null), "The Pack catalog entries"),
  ]);
  const series = await openRows("series_values", id, seriesRows, "complete");
  // getMetrics leaves Other Names out (they are read on their own); the stored column is opened here.
  const otherNamesOf = new Map((await openRows("metrics", id, await read<Row[]>(db().from("metrics").select("id, other_names").eq("workspace_id", id), "The Other Names"))).map((r) => [r.id as number, r.other_names]));
  const roles = new Map(memberships.map((m) => [m.user_id as string, m.role as string]));
  const emailOf = new Map(profiles.map((p) => [p.id as string, String(p.email ?? "").toLowerCase()]));
  const groupName = new Map(groups.map((g) => [g.id, g.name] as const));
  const metricName = new Map(metrics.map((m) => [m.id, m.name] as const));
  const dashboardName = new Map(dashboards.map((d) => [d.id as number, d.name as string]));
  const deckName = new Map(deckRows.map((d) => [d.id as number, d.name as string]));
  // A deck's slides are laid out on its first opening: until then it is its Deck Template's slides and the Metrics filling the Slots.
  const sideDecks: SideDeck[] = deckRows.map((d) => {
    const seed = ((d.document ?? {}) as { importSeed?: { template?: number; fills?: number[][] } }).importSeed;
    const body = deckTemplates.find((t) => t.id === seed?.template)?.body as { slides?: { shapes?: { widget?: { metricSlots?: number[] } }[] }[] } | undefined;
    const slides = (body?.slides ?? []).map((sl) => (sl.shapes ?? []).flatMap((sh) => (sh.widget ? [metricName.get(seed?.fills?.[sh.widget.metricSlots?.[0] ?? -1]?.[0] ?? -1) ?? "?"] : [])));
    return { name: String(d.name), owner: emailOf.get(d.owner_id as string) ?? null, slides };
  });

  // The file's Metric ids in a stored formula: `{slug}` was written for `{id}`; the other way round is what the file says.
  const slugToName = new Map(metrics.map((m) => [m.slug, m.name] as const));
  const workflowNames = new Map((await read<Row[]>(db().from("workflows").select("id, name").eq("workspace_id", id), "The Workflows")).map((f) => [f.id as number, String(f.name)]));
  const working = await liveWorking(id, emailOf, metrics);
  const workflowOf = new Map((await read<Row[]>(db().from("metrics").select("id, workflow_id").eq("workspace_id", id), "The Metrics' Workflows")).map((r) => [r.id as number, r.workflow_id as number | null]));
  const noteRows = await openRows("value_notes", id, await allRows<Row>((from, to) => mustRead<Row>(db().from("value_notes").select("id, metric_id, period_start, words").eq("workspace_id", id).eq("kind", "written").is("note_id", null).is("proposal", null).is("erased_at", null).order("id").range(from, to), "The notes could not be read.")));
  const partRows = await read<Row[]>(db().from("total_parts").select("total_id, part_id").eq("workspace_id", id), "The Total parts");
  const byPeriod = (metric: number, word: (o: (typeof observations)[number]) => string | null | undefined): Record<string, string> =>
    Object.fromEntries(observations.filter((o) => o.metric_id === metric).flatMap((o) => { const w = word(o); return w ? [[String(o.period_start).slice(0, 10), w]] : []; }));
  const sideMetrics: SideMetric[] = metrics.map((m) => ({
    name: m.name, unit: m.unit, format: m.format, decimals: m.decimals, unitPosition: m.unit_position, period: m.period, polarity: m.polarity, aggregation: m.aggregation,
    // A Total's formula is the add-up of its parts, which the file does not write as one.
    formula: m.formula === null || m.total ? null : m.formula.replace(/\{([^}]+)\}/g, (all, s: string) => (slugToName.has(s) ? `{${slugToName.get(s)}}` : all)),
    targetMin: m.target_min ?? null, targetMax: m.target_max ?? null, allowedMin: m.allowed_min ?? null, allowedMax: m.allowed_max ?? null,
    owner: emailOf.get(m.owner_id) ?? null,
    values: observations.filter((o) => o.metric_id === m.id).map((o) => ({ period: String(o.period_start).slice(0, 10), value: o.value })),
    // An Import reads as "import", whatever channel it was recorded under (as the Workspace Export does).
    sources: Object.fromEntries(observations.filter((o) => o.metric_id === m.id).map((o) => [String(o.period_start).slice(0, 10), o.imported ? "import" : o.source])),
    targets: Object.fromEntries(series.filter((s) => s.metric_id === m.id && s.kind === "target" && typeof s.value === "number").map((s) => [String(s.period_start).slice(0, 10), s.value as number])),
    projections: Object.fromEntries(series.filter((s) => s.metric_id === m.id && s.kind === "projection" && typeof s.value === "number").map((s) => [String(s.period_start).slice(0, 10), s.value as number])),
    tags: tagLinks.filter((l) => l.metric_id === m.id).map((l) => tagRows.find((t) => t.id === l.tag_id)?.name ?? ""),
    otherNames: otherNamesFrom(otherNamesOf.get(m.id)),
    submitters: tokenRows.filter((t) => t.metric_id === m.id).map((t) => emailOf.get(t.submitter_id as string) ?? "").filter(Boolean),
    workflow: workflowOf.get(m.id) ? workflowNames.get(workflowOf.get(m.id)!) ?? null : null,
    notes: Object.fromEntries(noteRows.filter((n) => n.metric_id === m.id).map((n) => [String(n.period_start).slice(0, 10), String(n.words ?? "")])),
    recorded: byPeriod(m.id, (o) => new Date(o.created_at).toISOString().slice(0, 10)),
    submittedBy: byPeriod(m.id, (o) => o.submitted_by_name),
    enteredBy: byPeriod(m.id, (o) => o.entered_by_name),
    parts: partRows.filter((p) => p.total_id === m.id).map((p) => metricName.get(p.part_id as number) ?? `#${p.part_id}`),
  }));

  // What each of the file's made-up people sees, as the core answers for that person.
  const seen: SideWorkspace["seen"] = {};
  for (const p of profiles) {
    const email = String(p.email ?? "").toLowerCase();
    if (!expectedPeople.includes(email)) continue;
    const [m, d, k] = await Promise.all([visibleMetricIds(id, p.id as string, metrics), visibleDashboards(id, p.id as string, undefined, true), visibleDecks(id, p.id as string, undefined, true)]);
    seen[email] = { metrics: [...m].map((x) => metricName.get(x) ?? `#${x}`), dashboards: d.map((x) => x.name), decks: k.map((x) => x.name) };
  }

  const theme = (themes[0] ?? { name: "", tokens: {}, slides: {} }) as { name: string; tokens: Record<string, unknown>; slides: { logo?: string | null } };
  const orderedWidgets = [...widgets].sort((a, b) => (a.y as number) - (b.y as number) || (a.x as number) - (b.x as number) || (a.id as number) - (b.id as number));
  return {
    slug: String(row.showcase_slug), name: String(row.name), timeZone: String(row.time_zone), yearStart: Number(row.year_start_month), acceptsOffers: row.accepts_offers === true,
    people: profiles.map((p) => ({ email: emailOf.get(p.id as string)!, name: String(p.name), role: roles.get(p.id as string) ?? "none" })),
    groups: groups.filter((g) => !g.everyone).map((g) => ({ name: g.name, members: g.members.map((u: string) => emailOf.get(u) ?? u) })),
    metrics: sideMetrics,
    dashboards: dashboards.map((d) => ({ name: d.name as string, owner: emailOf.get(d.owner_id as string) ?? null, widgets: orderedWidgets.filter((w) => w.dashboard_id === d.id).map((w) => ({ view: String(w.template), metrics: ((w.metric_ids as number[]) ?? []).map((x) => metricName.get(x) ?? foreign.get(x) ?? `#${x}`) })) })),
    decks: sideDecks,
    packs: installRows.map((i) => ({ pack: String(i.pack_id), version: String(i.version), source: String(i.source), catalog: packCatalogRows.filter((r) => r.pack_install_id === i.id).length, templates: packTemplateRows.filter((r) => r.pack_install_id === i.id).length })),
    feeds: feedRows.map((f) => ({ name: String(f.name), metrics: tokenRows.filter((t) => t.submitter_id === f.person_id).map((t) => metricName.get(t.metric_id as number) ?? `#${t.metric_id}`).sort() })),
    shares: shares.flatMap((s): SideShare[] => {
      const of = s.object_type === "metric" ? `metric:${metricName.get(s.object_id as number) ?? s.object_id}` : s.object_type === "deck" ? `deck:${deckName.get(s.object_id as number) ?? s.object_id}` : s.object_type === "dashboard" ? `dashboard:${dashboardName.get(s.object_id as number) ?? s.object_id}` : null;
      if (of === null) return [];
      // The Runner stays Editor of a dashboard it handed to its owner: its own Share is no part of the file.
      if (s.object_type === "dashboard" && s.role === "editor" && s.user_id && !emailOf.has(s.user_id as string) && roles.get(s.user_id as string) === "owner") return [];
      return [{ of, with: s.user_id ? `person:${emailOf.get(s.user_id as string) ?? s.user_id}` : `group:${groupName.get(s.group_id as number) ?? s.group_id}`, role: String(s.role) }];
    }),
    seen,
    theme: { name: theme.name, tokens: theme.tokens, logo: theme.slides?.logo ?? null },
    working,
  };
}

/** The file's own Metric ids in a formula, as the compiler holds them: names are what both sides share, so the file's `{id}` is
 * read as the Metric's name here. */
function formulaByName(formula: string | null, names: Map<string, string>): string | null {
  return formula === null ? null : formula.replace(/\{([^}]+)\}/g, (all, k: string) => (names.has(k) ? `{${names.get(k)}}` : all));
}

/** What the file says, compiled exactly as the Runner compiles it: every Workspace as a side, the Offers, and the compiled records
 * (the browser conformance run reads what a person should see from these, never from numbers copied by hand). Pure. */
export function expectedOf(showcase: string, file: ExpandedShowcase, ctx: CompileContext): { compiled: CompiledWorkspace[]; sides: SideWorkspace[]; offers: SideOffer[]; notMade: number } {
  const compiled = file.workspaces.map((w) => compileWorkspace(file, w, ctx));
  // An offered reference "<workspace>/<metric-id>" as the live side names the Metric of another Workspace: "<workspace>/<name>".
  const offeredName = (ref: string): string => {
    const slash = ref.indexOf("/"), slug = ref.slice(0, slash), id = ref.slice(slash + 1);
    return `${slug}/${compiled.find((c) => c.slug === slug)?.metrics.find((m) => m.id === id)?.name ?? id}`;
  };
  const sides = file.workspaces.map((w, i) => {
    const side = expectedWorkspace(showcase, compiled[i]!, w, offeredName);
    const names = new Map(compiled[i]!.metrics.map((m) => [m.id, m.name] as const));
    return { ...side, metrics: side.metrics.map((m) => ({ ...m, formula: formulaByName(m.formula, names) })) };
  });
  const { offers, notMade } = expectedOffers(file, compiled, sides);
  return { compiled, sides, offers, notMade };
}

/** Reads the live Showcase and compares it with the file; changes nothing. The caller has checked who may and that Showcases are on.
 * `ctx.now` must be the day the Showcase was built (a Metric's newest period is that day's). */
export async function verifyLive(showcase: string, file: ExpandedShowcase, ctx: CompileContext): Promise<VerifyReport> {
  const { sides, offers, notMade } = expectedOf(showcase, file, ctx);
  const expected: SideShowcase = { organisation: file.organisation.name.slice(0, 120), workspaces: sides, offers, workspaceCount: file.workspaces.length };

  const orgs = await read<Row[]>(db().from("organisations").select("id, name").eq("showcase_id", showcase), "The Organisation");
  const rows = await read<Row[]>(db().from("workspaces").select("id, name, time_zone, year_start_month, accepts_offers, showcase_slug").eq("showcase_id", showcase).order("showcase_slug"), "The Workspaces");
  const live: SideWorkspace[] = [];
  // A widget stores the source's Metric id; one of another Workspace of the Showcase is named "<workspace>/<name>" (ids are never repeated).
  const foreign = new Map<number, string>();
  for (const row of rows) for (const m of await getMetrics(row.id as string)) foreign.set(m.id, `${String(row.showcase_slug)}/${m.name}`);
  for (const row of rows) {
    const want = sides.find((s) => s.slug === row.showcase_slug);
    live.push(await liveWorkspace(showcase, row, want?.people.map((p) => p.email) ?? [], foreign));
  }
  const slugOf = new Map(rows.map((r) => [r.id as string, r.showcase_slug as string]));
  const ids = rows.map((r) => r.id as string);
  const offerRows = ids.length ? await read<Row[]>(db().from("offers").select("source_workspace_id, target_workspace_id, metric_id").in("source_workspace_id", ids).is("withdrawn_at", null), "The Offers") : [];
  const found: SideOffer[] = [];
  for (const o of offerRows) {
    const at = rows.find((r) => r.id === o.source_workspace_id)!;
    const name = (await getMetrics(at.id as string)).find((m) => m.id === o.metric_id)?.name ?? `#${o.metric_id}`;
    found.push({ source: slugOf.get(at.id as string)!, metric: name, target: slugOf.get(o.target_workspace_id as string) ?? String(o.target_workspace_id) });
  }
  const foundSide: SideShowcase = { organisation: (orgs[0]?.name as string | undefined) ?? null, workspaces: live, offers: found, workspaceCount: rows.length };

  // What the file asks for that nothing builds yet: said, counted, never skipped without a word.
  const notCompared: NotCompared[] = [
    { what: "Feed last-received times and Feed Keys", count: file.workspaces.reduce((n, w) => n + (w.feeds?.length ?? 0), 0), why: "none built: a simulated Feed has no key, so nothing is ever received" },
    { what: "connectors", count: file.workspaces.reduce((n, w) => n + (w.connectors?.length ?? 0), 0), why: "not built (intent only)" },
    { what: "Workspace profile fields (industry, country, currency, number style)", count: file.workspaces.reduce((n, w) => n + [w.industry, w.country, w.currency, w.numberStyle].filter((x) => x !== undefined).length, 0), why: "not built" },
    { what: "Metrics calculated from offered numbers", count: file.workspaces.reduce((n, w) => n + w.metrics.filter(isCalculatedOverOffered).length, 0), why: "built after the Offers and worked out by the job; their values are not compared" },
    { what: "Offers whose Metric has no made-up owner", count: notMade, why: "not made by design" },
  ];
  return compareShowcase(showcase, expected, foundSide, notCompared);
}
