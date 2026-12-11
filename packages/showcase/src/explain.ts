// `showcase explain` (GLOSSARY: Showcase File; spec 0098 A9): what a file will build, in plain words, so a person can
// read what a model wrote before anything is built, and the to-do list of connections only a person can make (spec
// 0098 "Later" rules 7 and 9: a Showcase never connects anything; the Runner leaves a named list). Pure.
import { PACK_CATALOG } from "./catalog.generated.js";
import { isCalculatedOverOffered, isOfferedRef, widgetMetricNames, type ExpandedShowcase } from "./format.js";
import { defaultOwner, resolveShares } from "./owners.js";
import { CONNECTOR_KINDS } from "./vocabulary.js";

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const CONNECTOR_NAME: Record<(typeof CONNECTOR_KINDS)[number], string> = { email: "Email", slack: "Slack", teams: "Microsoft Teams", "spreadsheet-link": "Spreadsheet Link", "crm-feed": "CRM Feed" };

/** What the person must do for a connection, by kind: nothing is connected for them. */
function todo(kind: (typeof CONNECTOR_KINDS)[number], workspace: string, program?: string): string {
  switch (kind) {
    case "slack": return `Connect Slack for ${workspace}: an Owner of the Slack workspace presses Add to Slack.`;
    case "teams": return `Connect Microsoft Teams for ${workspace}: an Owner sends the one-time code to the bot.`;
    case "spreadsheet-link": return `Link the spreadsheet for ${workspace}: someone with access to the sheet pastes its address.`;
    case "crm-feed": return `Run the CRM Feed for ${workspace}${program ? ` (${program})` : ""}: the operator deploys the program and gives it the Feed Key; Ziffr never runs it.`;
    case "email": return `Email for ${workspace}: nothing to connect; in a Showcase the messages wait in the Outbox and nothing is sent.`;
  }
}

/** The file's own name, version, author and licence as one line, or null when it has no `meta`. */
export function metaLine(file: Pick<ExpandedShowcase, "meta">): string | null {
  const m = file.meta;
  if (!m) return null;
  const parts = [m.name, m.version ? `version ${m.version}` : undefined, m.label ? `“${m.label}”` : undefined, m.author ? `by ${m.author}` : undefined, m.licence ? `licence ${m.licence}` : undefined].filter(Boolean);
  return parts.length ? `File: ${parts.join(", ")}.` : null;
}

/** A file, read as a few plain sentences, followed by the to-do list of connections. */
export function explain(file: ExpandedShowcase): string[] {
  const lines: string[] = [];
  const ws = file.workspaces;
  const metrics = ws.flatMap((w) => w.metrics);
  const fromCatalog = metrics.filter((m) => m.key).length;
  const people = ws.reduce((n, w) => n + (w.people?.length ?? 0), 0);
  const generatedCast = ws.filter((w) => !w.people?.length).length;
  const dashboards = ws.reduce((n, w) => n + (w.dashboards?.length ?? 0), 0);
  const decks = ws.reduce((n, w) => n + (w.decks?.length ?? 0), 0);
  const offers = ws.reduce((n, w) => n + (w.offers ?? []).reduce((m, o) => m + o.metrics.length * o.to.length, 0), 0);
  const accepting = ws.filter((w) => w.acceptsOffers).map((w) => w.name);
  const packs = new Set(metrics.map((m) => m.pack ?? (m.key ? Object.keys(PACK_CATALOG).find((p) => PACK_CATALOG[p].metrics.includes(m.key!)) : undefined)).filter(Boolean));

  const meta = metaLine(file);
  if (meta) lines.push(meta);
  lines.push(`${file.organisation.name}: ${plural(ws.length, "Workspace")} in one Organisation (${ws.map((w) => w.name).slice(0, 8).join(", ")}${ws.length > 8 ? `, and ${ws.length - 8} more` : ""}).`);
  lines.push(`${plural(people, "made-up person", "made-up people")} written out${generatedCast ? `, and a generated cast with plain role names in ${plural(generatedCast, "Workspace")}` : ""}.`);
  lines.push(`${plural(metrics.length, "Metric")}: ${fromCatalog} from the Metric Catalog${packs.size ? ` (${[...packs].join(", ")})` : ""}, ${metrics.length - fromCatalog} declared. The numbers are made up: ${metrics.filter((m) => m.values).length} Metrics have literal values, the rest follow a seeded shape, so the same file gives the same numbers every time.`);
  lines.push(`${plural(dashboards, "Dashboard")} and ${plural(decks, "Deck")}.`);
  // A widget that charts what other Workspaces offer is said out loud, with how many numbers (spec 0100 decision 17).
  const offeredLines = ws.flatMap((w) => ([["Dashboard", w.dashboards], ["Deck", w.decks]] as const).flatMap(([label, list]) => (list ?? []).flatMap((d) => {
    const refs = [...new Set((d.widgets ?? []).flatMap((x) => widgetMetricNames(x)).filter(isOfferedRef))];
    return refs.length ? [`The ${label} “${d.name}” of ${w.name} charts ${plural(refs.length, "offered number")} from ${[...new Set(refs.map((r) => r.split("/")[0]!))].slice(0, 6).join(", ")}.`] : [];
  })));
  lines.push(...offeredLines.slice(0, 10), ...(offeredLines.length > 10 ? [`and ${offeredLines.length - 10} more with offered numbers.`] : []));
  // Who owns what and who sees what, with the defaults said out loud (a file that says nothing still shows its people their numbers).
  const sharing = ws.map((w) => ({ w, n: resolveShares(w).length })).filter((x) => (x.w.people?.length ?? 0) > 0);
  const own = (w: (typeof ws)[number]) => defaultOwner(w);
  const defaults = sharing.filter((x) => x.w.shares === undefined);
  if (sharing.length === 0) lines.push("Owners and Shares: no made-up people written out, so nothing is shared.");
  else {
    lines.push(`Owners and Shares: ${plural(sharing.reduce((n, x) => n + x.n, 0), "Share")} in ${plural(sharing.length, "Workspace")}. A Metric belongs to its \`owner\`, else to the first Owner or Admin of the Workspace${sharing.some((x) => !own(x.w)) ? " (a Workspace with none keeps them with the Workspace's Owner)" : ""}.`);
    if (defaults.length) lines.push(`  - ${plural(defaults.length, "Workspace")} (${defaults.map((x) => x.w.name).slice(0, 5).join(", ")}${defaults.length > 5 ? ", ..." : ""}) say nothing about \`shares\`, so every Metric and Dashboard is shared as viewer with every person but its owner, Guests included.`);
  }
  lines.push(offers > 0 ? `${plural(offers, "Offer")} of a Metric to another Workspace; ${accepting.length ? `accepted by ${accepting.join(", ")}` : "no Workspace accepts them yet"}.` : "No Offers.");
  const calcs = ws.reduce((n, w) => n + w.metrics.filter(isCalculatedOverOffered).length, 0);
  if (calcs > 0) lines.push(`${plural(calcs, "Metric")} calculated from numbers other Workspaces offer; each needs its Offer to allow calculations, and none can be offered on, carry an Alert or sit on a Dashboard yet.`);
  lines.push(`${plural(file.themes?.length ?? 0, "Theme")} of its own${file.themes?.some((t) => t.logo) ? ", with a logo" : ""}; every other Workspace uses a standard Theme.`);

  const steps = ws.flatMap((w) => (w.connectors ?? []).map((c) => todo(c.kind, w.name, c.program)));
  // 40 companies each asking for the same thing is one line, with a count.
  const counted = new Map<string, number>();
  for (const w of ws) for (const c of w.connectors ?? []) {
    const k = `${CONNECTOR_NAME[c.kind]}${c.program ? ` (${c.program})` : ""}`;
    counted.set(k, (counted.get(k) ?? 0) + 1);
  }
  lines.push("");
  if (steps.length === 0) lines.push("Connections only a person can make: none.");
  else {
    lines.push(`Connections only a person can make (nothing is connected for you): ${[...counted].map(([k, n]) => `${k} in ${plural(n, "Workspace")}`).join("; ")}.`);
    for (const s of steps.slice(0, 12)) lines.push(`  - ${s}`);
    if (steps.length > 12) lines.push(`  - and ${steps.length - 12} more of the same kinds.`);
  }
  return lines;
}
