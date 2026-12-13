// `showcase handover --html` (GLOSSARY: Showcase File): the customer handover summary as ONE standalone HTML page, printable to PDF,
// in the customer's own Theme. Pure: the checked, expanded file goes in, a string comes out; no network, no fonts to fetch, no script.
// Every piece of text from the file is escaped; colours are re-checked as hex; the logo is accepted only as a PNG or JPEG data address.
// Like `handover.ts` it never prints a seed, a comment or `meta.note`. The deep links use the Showcase's own https address (`baseUrl`), else a placeholder that opens nothing.
import { formulaOfferedRefs, type ExpandedShowcase, type ShowcaseMetric, type ShowcaseWorkspace } from "./format.js";
import { generate, seriesLimits } from "./generate.js";

/** What the page may be told besides the file. */
export type HandoverHtmlOptions = {
  /** Where the app lives; every "Change this" link starts here. A placeholder until the Showcase has an address. */
  baseUrl?: string;
  /** The Theme's logo as a `data:image/png;base64,...` or `data:image/jpeg;base64,...` address, read by the caller from the folder. */
  logoDataUri?: string;
};

type Person = NonNullable<ShowcaseWorkspace["people"]>[number];

const CHANNEL: Record<string, string> = { mail: "Email reply", slack: "Slack", web_form: "Web form", api: "A system sends it in", telegram: "Telegram", teams: "Microsoft Teams", import: "Spreadsheet import" };
const LEVEL: Record<string, string> = { must: "Must", should: "Should", nice: "Nice to have" };
const REASON: Record<string, string> = { unclear: "Not clear yet", postponed: "Postponed", "waiting-on-someone": "Waiting on someone", "decided-later": "To be decided later" };
const PERIOD: Record<string, string> = { day: "every day", week: "every week", month: "every month", quarter: "every quarter", year: "every year" };
const DAYS: Record<string, string> = { "every-day": "every day", weekdays: "on weekdays", monday: "on Mondays", friday: "on Fridays", "month-end": "at month end" };
const ROLE: Record<string, string> = { owner: "Owner", admin: "Admin", member: "Member", guest: "Guest" };
/** Font stacks by Font Set: only these fixed strings reach the page's style, never text from the file. */
const STACKS: Record<string, string> = {
  plex: "'IBM Plex Sans', 'Helvetica Neue', Arial, sans-serif", franklin: "'Libre Franklin', 'Franklin Gothic Medium', Arial, sans-serif", inter: "Inter, 'Helvetica Neue', Arial, sans-serif",
  editorial: "Georgia, 'Times New Roman', serif", office: "Calibri, Carlito, Arial, sans-serif", classic: "Georgia, 'Times New Roman', serif", survey: "Verdana, Arial, sans-serif", "front-page": "Georgia, 'Times New Roman', serif",
};
const PLAIN = "system-ui, -apple-system, 'Segoe UI', Arial, sans-serif";
const LIGHT = { accent: "#1F4E79", canvas: "#FFFFFF", surface: "#F5F6F8", ink: "#1B1F24", muted: "#68707A", good: "#1A7F4B", bad: "#B42318" };
const DARK = { accent: "#7FB2E5", canvas: "#14171B", surface: "#1E2329", ink: "#ECEFF2", muted: "#9AA3AD", good: "#4CC38A", bad: "#F07167" };
const HEX = /^#[0-9A-Fa-f]{6}$/;
const LOGO = /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/;
const CAP = 12;
const PLACEHOLDER = "https://showcase.example.invalid";

/** Escapes text for HTML, attributes included. */
export const esc = (s: unknown): string => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const human = (s: string) => { const t = s.replace(/[-_]+/g, " ").trim(); return t.charAt(0).toUpperCase() + t.slice(1); };
const metricName = (m: ShowcaseMetric) => m.name ?? human(m.key ?? m.id);
const nameOf = (w: ShowcaseWorkspace, id: string) => w.people?.find((p) => p.id === id)?.name ?? id;
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

type Link = { label: string; href: string };

/** The Metric page is named by the app's own slug of the Metric's name; a Catalog Metric's name is not in the file, so it gets the list. */
const metricRoute = (m: ShowcaseMetric) => { const slug = m.name?.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""); return slug ? `/metrics/${slug}` : "/metrics"; };

/** The Showcase's own https origin, or the placeholder: nothing else is ever put into a link. */
export function safeOrigin(given: string | undefined): string {
  try { const u = new URL(given ?? ""); if (u.protocol === "https:" && !u.username && !u.password) return u.origin; } catch { /* placeholder */ }
  return PLACEHOLDER;
}

/** Turns a place such as `workspaces[1].metrics[0]` into plain words and the screen where it is changed. */
function place(file: ExpandedShowcase, path: string, base: string): Link {
  const t = [...path.matchAll(/\[(\d+)\]|([A-Za-z][A-Za-z0-9]*)/g)].map((m) => (m[1] !== undefined ? Number(m[1]) : m[2]!));
  // The app picks the Workspace from the person who signed in with the visit link, so a link is only an origin and a route.
  const href = (route: string) => `${base}${route}`;
  if (t[0] === "themes") return { label: `Look: ${file.themes?.[Number(t[1])]?.name ?? "Theme"}`, href: href("/themes") };
  const w = t[0] === "workspaces" ? file.workspaces[Number(t[1])] : undefined;
  if (!w) return { label: "Organisation", href: href("/settings/workspace") };
  const kind = t[2];
  const item = typeof t[3] === "number" ? t[3] : undefined;
  const at = <T,>(list: T[] | undefined) => (item === undefined ? undefined : list?.[item]);
  switch (kind) {
    case "metrics": { const m = at(w.metrics); return { label: `${w.name}: Metric ${m ? metricName(m) : ""}`.trim(), href: href(m ? metricRoute(m) : "/metrics") }; }
    case "dashboards": return { label: `${w.name}: Dashboard ${at(w.dashboards)?.name ?? ""}`.trim(), href: href("/dashboards") };
    case "decks": return { label: `${w.name}: Deck ${at(w.decks)?.name ?? ""}`.trim(), href: href("/decks") };
    case "workflows": return { label: `${w.name}: Workflow ${at(w.workflows)?.name ?? ""}`.trim(), href: href("/workflows") };
    case "people": case "groups": case "shares": return { label: `${w.name}: who gets what`, href: href("/connectors/who-gets-what") };
    case "connectors": case "feeds": { const c = kind === "connectors" ? at(w.connectors) : undefined; const out = c && ["email", "slack", "teams"].includes(c.kind); return { label: `${w.name}: ${kind === "feeds" ? "Feed" : "Connection"} ${c ? human(c.kind) : ""}`.trim(), href: href(out ? "/connectors/going-out" : "/connectors/coming-in") }; }
    case "alerts": return { label: `${w.name}: Alert`, href: href("/settings/alerts") };
    case "standIns": return { label: `${w.name}: Stand-in`, href: href("/workflows") };
    default: return { label: w.name, href: href("/settings/workspace") };
  }
}

/** Renders each Workspace, then shows identical results once under the list of Workspaces they apply to. */
function grouped(ws: ShowcaseWorkspace[], render: (w: ShowcaseWorkspace, i: number) => string): string {
  const groups = new Map<string, { names: string[]; html: string }>();
  ws.forEach((w, i) => {
    const html = render(w, i);
    if (!html) return;
    const key = html.replace(/href="[^"]*"/g, "");
    const g = groups.get(key) ?? { names: [], html };
    g.names.push(w.name); groups.set(key, g);
  });
  return [...groups.values()].map((g) => `<h3>${esc(g.names.join(", "))}</h3>${g.names.length > 1 ? `<p class="muted">The same for each of these ${g.names.length} Workspaces.</p>` : ""}${g.html}`).join("");
}

const changeLink = (l: Link) => `<a class="change" href="${esc(l.href)}">Change this</a>`;

/** The channel, senders and rhythm each Metric of a Workspace arrives by, grouped by channel. */
function arrival(w: ShowcaseWorkspace) {
  const groups = new Map<string, { people: Set<string>; metrics: ShowcaseMetric[]; rhythm: Set<string> }>();
  for (const m of w.metrics) {
    if (m.formula || m.totalOf) continue;
    const subs = (m.submitters ?? []).map((id) => w.people?.find((p) => p.id === id)).filter((p): p is Person => p !== undefined);
    const wf = w.workflows?.find((x) => x.id === m.workflow);
    const rhythm = wf?.asking ? `${DAYS[wf.asking.days] ?? wf.asking.days}${wf.asking.hour !== undefined ? ` at ${wf.asking.hour}:00` : ""}` : PERIOD[m.period ?? "month"] ?? "every month";
    const channels = new Set<string>(subs.length ? subs.map((p) => p.source ?? m.source ?? (p.mix?.[0]?.source) ?? "web_form") : [m.source ?? "web_form"]);
    for (const ch of channels) {
      const g = groups.get(ch) ?? { people: new Set<string>(), metrics: [], rhythm: new Set<string>() };
      subs.filter((p) => (p.source ?? m.source ?? p.mix?.[0]?.source ?? "web_form") === ch).forEach((p) => g.people.add(p.name));
      if (m.submittedBy && !subs.length) g.people.add(nameOf(w, m.submittedBy));
      g.metrics.push(m); g.rhythm.add(rhythm); groups.set(ch, g);
    }
  }
  return groups;
}

const chips = (names: string[], cap = CAP) => `${names.slice(0, cap).map((n) => `<span class="chip">${esc(n)}</span>`).join("")}${names.length > cap ? `<span class="chip more">+${names.length - cap} more</span>` : ""}`;

function flowDiagram(w: ShowcaseWorkspace): string {
  const rows = [...arrival(w)].map(([ch, g]) => {
    const who = [...g.people];
    return `<div class="flow"><div class="node from"><b>${esc(CHANNEL[ch] ?? human(ch))}</b><small>${esc(who.length ? who.slice(0, 3).join(", ") + (who.length > 3 ? ` and ${who.length - 3} more` : "") : "whoever knows the number")}</small></div>
<div class="arrow"><span>${esc([...g.rhythm].join(" / "))}</span></div><div class="node ziffr"><b>Ziffr</b><small>keeps the record</small></div><div class="arrow plain"></div>
<div class="node to">${chips(g.metrics.map(metricName), 8)}</div></div>`;
  });
  return rows.join("") || `<p class="muted">No Metric here is filled in by a person or system.</p>`;
}

function stepsOf(w: ShowcaseWorkspace, wf: NonNullable<ShowcaseWorkspace["workflows"]>[number]): string[] {
  const who = (wf.approvers ?? []).map((id) => nameOf(w, id)).join(", ") || "the Owner";
  if (wf.steps) return wf.steps.map((s) => {
    if (s.type === "remind") return `Remind the sender ${s.daysBefore} days before it is due`;
    if (s.type === "escalate") return `${s.daysAfter} days late: ask the ${s.to === "owner" ? "Owner" : "Stand-in"}`;
    if (s.type === "check") return `Check for an unusual change (${s.changePct}% or more)`;
    if (s.type === "approve") return `Ask ${(s.approvers).map((id) => nameOf(w, id)).join(", ")} to approve`;
    return s.lock ? "Publish and lock the period" : "Publish";
  });
  if (wf.template === "reminders") return ["Remind 2 days before it is due", "Ask the Stand-in, then the Owner", "Publish"];
  if (wf.template === "approval") return [`Ask ${who} to approve`, "Publish"];
  return ["Remind the sender", "Ask the Stand-in, then the Owner", "Check for unusual values", `Ask ${who} to approve`, "Publish and lock the period"];
}

function workflowDiagram(w: ShowcaseWorkspace, base: string, file: ExpandedShowcase, wi: number): string {
  return (w.workflows ?? []).map((wf, i) => {
    const steps = stepsOf(w, wf);
    const link = place(file, `workspaces[${wi}].workflows[${i}]`, base);
    return `<div class="card"><div class="head"><h4>${esc(wf.name)}</h4>${changeLink(link)}</div><ol class="steps">${steps.map((s) => `<li>${esc(s)}</li>`).join("")}</ol>
<p class="muted">Values are due ${esc(wf.dueWorkingDays ?? 3)} working days after the period ends.${wf.asking ? ` Ziffr asks ${esc(DAYS[wf.asking.days] ?? "")}.` : ""}</p></div>`;
  }).join("");
}

/** Who sees which Dashboard, Deck and Metric: what the Workspace's Shares say; without Shares everyone but the Owner sees everything. */
function whoGetsWhat(w: ShowcaseWorkspace): string {
  const people = w.people ?? [];
  if (!people.length) return "";
  const groupsOf = (id: string) => (w.groups ?? []).filter((g) => g.members.includes(id)).map((g) => g.name);
  const sees = (id: string, pick: (s: NonNullable<ShowcaseWorkspace["shares"]>[number]) => boolean): boolean => {
    const owner = people.find((p) => p.id === id)?.role === "owner";
    if (owner) return true;
    if (w.shares === undefined) return true;
    return w.shares.some((s) => pick(s) && (s.person === id || (s.group !== undefined && groupsOf(id).includes(s.group))));
  };
  const cols = [
    ...(w.dashboards ?? []).map((d) => ({ head: d.name, kind: "Dashboard", has: (id: string) => sees(id, (s) => s.dashboard === d.name) })),
    ...(w.decks ?? []).map((d) => ({ head: d.name, kind: "Deck", has: (id: string) => sees(id, (s) => s.deck === d.name) })),
  ].slice(0, 6);
  const own = (id: string) => w.metrics.filter((m) => (m.owner ?? people.find((p) => p.role === "owner" || p.role === "admin")?.id) === id).length;
  const shared = (id: string) => w.metrics.filter((m) => sees(id, (s) => s.metric === m.id)).length;
  return `<div class="scroll"><table class="grid"><thead><tr><th>Person</th><th>Role</th><th>Metrics (own / see)</th>${cols.map((c) => `<th>${esc(c.head)}<small>${c.kind}</small></th>`).join("")}</tr></thead><tbody>${people.slice(0, 14).map((p) =>
    `<tr><td>${esc(p.name)}</td><td>${esc(ROLE[p.role] ?? p.role)}</td><td>${own(p.id)} / ${shared(p.id)}</td>${cols.map((c) => `<td class="${c.has(p.id) ? "yes" : "no"}">${c.has(p.id) ? "&#10003;" : "&ndash;"}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
}

/** The Metric's numbers as the build seeds them (same generator, same seed, same length), with the file's own corrections; a total adds its parts. */
export function seriesOf(w: ShowcaseWorkspace, m: ShowcaseMetric, depth = 0): number[] {
  if (m.totalOf && depth < 3) {
    const parts = m.totalOf.map((id) => w.metrics.find((x) => x.id === id)).filter((x): x is ShowcaseMetric => x !== undefined).map((x) => seriesOf(w, x, depth + 1));
    const n = Math.min(...parts.map((p) => p.length));
    return parts.length && n > 0 ? Array.from({ length: n }, (_, k) => parts.reduce((t, p) => t + p[p.length - n + k]!, 0)) : [];
  }
  if (m.formula && !m.key) return [];
  const n = m.values?.length ?? m.periods ?? 24;
  const v = [...(m.values ?? generate({ shape: m.shape ?? "steady-growth", ...(m.level !== undefined ? { level: m.level } : {}), ...(m.from !== undefined ? { from: m.from } : {}), ...(m.to !== undefined ? { to: m.to } : {}), ...seriesLimits(m, m.unit === "percent"), periods: n, seed: `${w.slug}/${m.id}/${m.seed ?? 0}` }))];
  for (const p of m.points ?? []) if (p.value !== undefined && p.at >= 0 && p.at < v.length) v[p.at] = p.value;
  return v;
}

/** A small line chart of the Metric's own numbers from the file; none for a number Ziffr works out from others it cannot add up here. */
function spark(w: ShowcaseWorkspace, m: ShowcaseMetric): string {
  const v = seriesOf(w, m);
  if (v.length < 2) return `<small class="muted">Worked out by Ziffr</small>`;
  const lo = Math.min(...v), hi = Math.max(...v), span = hi - lo || 1;
  const pts = v.map((x, i) => `${(i / Math.max(v.length - 1, 1) * 118 + 1).toFixed(1)},${(30 - ((x - lo) / span) * 28).toFixed(1)}`).join(" ");
  const up = v[v.length - 1]! >= v[0]!;
  const good = (m.polarity ?? "higher") === "lower" ? !up : up;
  return `<svg viewBox="0 0 120 32" width="120" height="32" role="img" aria-label="${esc(`Trend of ${metricName(m)}, ${v.length} periods`)}"><polyline fill="none" stroke="var(${good ? "--good" : "--bad"})" stroke-width="2" stroke-linejoin="round" points="${pts}"/></svg>`;
}

function metricCards(w: ShowcaseWorkspace, wi: number, file: ExpandedShowcase, base: string): string {
  return `<div class="cards">${w.metrics.slice(0, 8).map((m, i) => `<div class="mini"><b>${esc(metricName(m))}</b>${spark(w, m)}<div class="head"><small>${esc(m.formula || m.totalOf ? "calculated" : (CHANNEL[m.source ?? "web_form"] ?? ""))}</small>${changeLink(place(file, `workspaces[${wi}].metrics[${i}]`, base))}</div></div>`).join("")}</div>${w.metrics.length > 8 ? `<p class="muted">and ${w.metrics.length - 8} more Metrics.</p>` : ""}`;
}

/** A formula in plain words: the Metrics it uses, by name; the formula itself stays as small text beside it. */
function plainCalc(w: ShowcaseWorkspace, m: ShowcaseMetric, file?: ExpandedShowcase): string {
  if (m.totalOf) return `The sum of ${m.totalOf.map((id) => { const x = w.metrics.find((y) => y.id === id); return x ? metricName(x) : human(id); }).join(", ")}`;
  const used = w.metrics.filter((x) => x.id !== m.id && new RegExp(`(^|[^A-Za-z0-9-])${x.id.replace(/[^A-Za-z0-9-]/g, "")}($|[^A-Za-z0-9-])`).test(m.formula ?? "")).map(metricName);
  // A number another Workspace offers (spec 0104): named with who offers it, and said to need that Workspace's switch.
  const offered = formulaOfferedRefs(m.formula).map((ref) => {
    const sw = file?.workspaces.find((x) => x.slug === ref.slice(0, ref.indexOf("/")));
    const sm = sw?.metrics.find((x) => x.id === ref.slice(ref.indexOf("/") + 1));
    return sw && sm ? `${metricName(sm)} (offered by ${sw.name})` : ref;
  });
  const all = [...used, ...offered];
  return all.length ? `Worked out by Ziffr from ${all.join(" and ")}${offered.length ? "; the offer allows calculations" : ""}` : "Worked out by Ziffr from other numbers";
}

function calculated(w: ShowcaseWorkspace, wi: number, file: ExpandedShowcase, base: string): string {
  const rows = w.metrics.map((m, i) => ({ m, i })).filter(({ m }) => m.formula || m.totalOf);
  if (!rows.length) return "";
  return `<h4>Worked out by Ziffr</h4><div class="scroll"><table class="grid left"><thead><tr><th>Metric</th><th>How it is worked out</th><th></th></tr></thead><tbody>${rows.map(({ m, i }) =>
    `<tr><td>${esc(metricName(m))}</td><td>${esc(plainCalc(w, m, file))}${m.formula ? `<div><small>Formula: <code>${esc(m.formula)}</code></small></div>` : ""}</td><td>${changeLink(place(file, `workspaces[${wi}].metrics[${i}]`, base))}</td></tr>`).join("")}</tbody></table></div>`;
}

function requirements(file: ExpandedShowcase, base: string): string {
  const b = file.brief;
  if (!b?.requirements?.length) return `<p class="muted">This file carries no brief, so there is no requirement list.</p>`;
  const cov = new Map((b.coverage ?? []).map((c) => [c.ref, c]));
  return `<div class="scroll"><table class="req"><thead><tr><th>#</th><th>What you asked for</th><th>How important</th><th>Where it is set up</th></tr></thead><tbody>${b.requirements.map((r) => {
    const c = cov.get(r.id);
    const where = c?.results ? c.results.slice(0, 4).map((p) => { const l = place(file, p, base); return `<div>${esc(l.label)} ${changeLink(l)}</div>`; }).join("") + (c.results.length > 4 ? `<div class="muted">and ${c.results.length - 4} more places</div>` : "")
      : c?.gap ? `<div class="gap">Not set up yet: ${esc(c.gap)}</div>` : `<div class="gap">Not set up yet.</div>`;
    return `<tr><td><b>${esc(r.id)}</b></td><td>${esc(r.text)}</td><td><span class="pill ${esc(r.level)}">${esc(LEVEL[r.level] ?? r.level)}</span></td><td>${where}</td></tr>`;
  }).join("")}</tbody></table></div>`;
}

/** What the brief was silent about and we chose: read from the defaults the file relies on, grouped by identical wording. */
function suggestions(file: ExpandedShowcase, base: string): string {
  const items = new Map<string, { names: string[]; link: Link }>();
  file.workspaces.forEach((w) => {
    const silent = w.metrics.filter((m) => !m.formula && !m.totalOf && !m.source && !(m.submitters ?? []).length);
    const add = (text: string, route: string) => { const e = items.get(text) ?? { names: [], link: { label: w.name, href: `${base}${route}` } }; e.names.push(w.name); items.set(text, e); };
    if (silent.length) add(`${plural(silent.length, "number")} (${silent.slice(0, 4).map(metricName).join(", ")}${silent.length > 4 ? ", ..." : ""}) had no stated source, so we suggest a web form that a person fills in.`, "/connectors/coming-in");
    if (w.shares === undefined && (w.people ?? []).length > 1) add("Nothing was said about who sees what, so we suggest that everyone sees everything except the Owner's own settings.", "/connectors/who-gets-what");
    if (!w.workflows?.length && w.metrics.length) add("No review of figures was asked for, so we suggest none: values count as soon as they arrive.", "/workflows");
  });
  if (!file.themes?.length) items.set("No look was given, so we use the standard Ziffr look.", { names: [], link: { label: "Look", href: `${base}/themes` } });
  if (!items.size) return `<p class="muted">Nothing here was guessed: every choice came from your brief.</p>`;
  return `<p>Where your brief said nothing, we made a sensible choice so you have something to react to. Each is easy to change.</p>${[...items].map(([t, e]) =>
    `<div class="card suggest"><p>${esc(t)}</p><p class="links"><small>${e.names.length ? `Applies to: ${esc(e.names.join(", "))}` : ""}</small> ${changeLink(e.link)}</p></div>`).join("")}`;
}

function stillOpen(file: ExpandedShowcase): string {
  const qs = file.brief?.openQuestions ?? [];
  if (!qs.length) return `<p class="muted">Nothing is open.</p>`;
  return `<div class="scroll"><table class="req"><thead><tr><th>#</th><th>Question</th><th>Why open</th><th>Who answers</th><th>By</th><th>Until then we assume</th></tr></thead><tbody>${qs.map((q) =>
    `<tr><td><b>${esc(q.id)}</b></td><td>${esc(q.text)}</td><td>${esc(REASON[q.reason] ?? q.reason)}</td><td>${esc(q.owner ?? "to be agreed")}</td><td>${esc(q.date ?? "no date yet")}</td><td>${esc(q.assumption ? `${q.assumption} (a guess)` : "nothing yet")}</td></tr>`).join("")}</tbody></table></div>`;
}

function nextSteps(file: ExpandedShowcase): string {
  const qs = file.brief?.openQuestions ?? [];
  const items = [
    ...qs.slice(0, 5).map((q) => `${esc(q.owner ?? "Someone")} answers ${esc(q.id)}${q.date ? ` by ${esc(q.date)}` : ""}.`),
    "You look at the Showcase as two or three of the people above and tell us what is missing or wrong.",
    "We change what you tell us to change; each &ldquo;Change this&rdquo; link shows where.",
    "When you are happy, we set up your own Workspace the same way, with your real people and numbers.",
  ];
  return `<div class="next"><h3>Next steps</h3><ol>${items.map((i) => `<li>${i}</li>`).join("")}</ol></div>`;
}

/** The whole page. */
export function handoverHtml(file: ExpandedShowcase, opts: HandoverHtmlOptions = {}): string {
  const base = safeOrigin(opts.baseUrl);
  const themeName = file.workspaces[0]?.theme;
  const theme = file.themes?.find((t) => t.name === themeName) ?? file.themes?.[0];
  const dark = theme?.base === "ziffr-dark";
  const colors = { ...(dark ? DARK : LIGHT) } as Record<string, string>;
  for (const [k, v] of Object.entries(theme?.colors ?? {})) if (typeof v === "string" && HEX.test(v) && k in colors) colors[k] = v;
  const heading = STACKS[theme?.fontSet ?? ""] ?? PLAIN;
  const logo = opts.logoDataUri && LOGO.test(opts.logoDataUri) ? opts.logoDataUri : undefined;
  const title = file.meta?.name ?? file.organisation.name;
  const ws = file.workspaces;
  const css = `:root{--accent:${colors.accent};--canvas:${colors.canvas};--surface:${colors.surface};--ink:${colors.ink};--muted:${colors.muted};--good:${colors.good};--bad:${colors.bad};--font:${heading}}
*{box-sizing:border-box;min-width:0}body{margin:0;overflow-wrap:anywhere;background:var(--canvas);color:var(--ink);font:16px/1.5 var(--font)}main{max-width:1040px;margin:0 auto;padding:32px 24px 64px}
h1,h2,h3,h4{line-height:1.2}h2{margin:48px 0 12px;padding-top:12px;border-top:3px solid var(--accent);font-size:26px}h3{margin:28px 0 8px;font-size:19px}h4{margin:16px 0 6px}
header.top{display:flex;gap:20px;align-items:center;border-bottom:1px solid var(--muted);padding-bottom:20px}header.top img{max-height:64px;max-width:200px}header.top h1{margin:0;font-size:32px}
.muted,small{color:var(--muted)}.lead{font-size:18px}a{color:var(--accent)}a.change{font-size:13px;white-space:nowrap;margin-left:6px}
.scroll{overflow-x:auto;max-width:100%}table{width:100%;min-width:560px;border-collapse:collapse;margin:12px 0;font-size:15px}th,td{padding:8px 10px;border-bottom:1px solid var(--surface);vertical-align:top;text-align:left}th{background:var(--surface);font-size:13px;text-transform:uppercase;letter-spacing:.04em}
table.grid td.yes{color:var(--good);text-align:center;font-weight:700}table.grid td.no{color:var(--muted);text-align:center}table.grid:not(.left) th small{display:block;text-transform:none;letter-spacing:0}
.pill{display:inline-block;padding:2px 10px;border-radius:99px;font-size:13px;font-weight:600;background:var(--surface);border:1px solid var(--muted)}.pill.must{background:var(--accent);color:var(--canvas);border-color:var(--accent)}
.gap{color:var(--bad)}.card{background:var(--surface);border-radius:10px;padding:14px 16px;margin:12px 0}.head{display:flex;justify-content:space-between;align-items:baseline;gap:8px}.head h4{margin:0}
.flow{display:flex;align-items:stretch;gap:0;margin:10px 0;flex-wrap:wrap}.node{background:var(--surface);border:1px solid var(--muted);border-radius:10px;padding:10px 14px;flex:0 1 150px}.node b,.node small{display:block}
.node.ziffr{background:var(--accent);color:var(--canvas);border-color:var(--accent)}.node.ziffr small{color:var(--canvas)}.node.to{flex:1 1 200px}
.arrow{display:flex;align-items:center;justify-content:center;flex:0 0 110px;padding:0 6px;position:relative;font-size:12px;color:var(--muted);text-align:center}.arrow:after{content:"";position:absolute;left:0;right:0;top:50%;border-top:2px solid var(--accent)}.arrow span{position:relative;z-index:1;background:var(--canvas);padding:0 4px}.arrow.plain{flex-basis:36px}
@media(max-width:640px){main{padding:20px 14px 48px}header.top{flex-wrap:wrap}header.top h1{font-size:24px}.flow{flex-direction:column}.node,.node.to{flex:0 0 auto}.arrow,.arrow.plain{flex:0 0 40px}.arrow:after{left:50%;right:auto;top:0;bottom:0;border-top:0;border-left:2px solid var(--accent)}ol.steps li{margin-bottom:8px}ol.steps li:not(:last-child):after{display:none}}
.chip{display:inline-block;margin:2px 4px 2px 0;padding:2px 10px;border-radius:99px;background:var(--canvas);border:1px solid var(--muted);font-size:13px}
ol.steps{display:flex;gap:0;list-style:none;padding:0;margin:10px 0;flex-wrap:wrap;counter-reset:s}ol.steps li{counter-increment:s;background:var(--canvas);border:1px solid var(--accent);padding:8px 14px 8px 28px;margin-right:10px;border-radius:8px;position:relative;font-size:14px}
ol.steps li:before{content:counter(s);position:absolute;left:8px;top:8px;font-weight:700;color:var(--accent)}ol.steps li:not(:last-child):after{content:"\\2192";position:absolute;right:-18px;top:8px;color:var(--accent)}
.cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:12px}.mini{background:var(--surface);border-radius:10px;padding:10px 12px}.mini b{display:block;font-size:14px}
.suggest .links span{margin-right:14px;font-size:14px}.next{border:3px solid var(--accent);border-radius:12px;padding:8px 24px 16px;margin-top:40px}code{font-size:13px;background:var(--surface);padding:1px 5px;border-radius:4px;word-break:break-word}
footer{margin-top:48px;color:var(--muted);font-size:13px}@page{margin:14mm}@media print{*{-webkit-print-color-adjust:exact;print-color-adjust:exact}body{font-size:12px}main{max-width:none;padding:0}.scroll{overflow:visible}table{min-width:0;font-size:12px}thead{display:table-header-group}h2{break-before:auto}h3,h4{break-after:avoid}.node,.chip,.pill{border-color:var(--muted)}h2{break-after:avoid}.card,.mini,tr,.flow{break-inside:avoid}a.change{display:none}.next{break-inside:avoid}}`;
  const out: string[] = [];
  out.push(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}: what we set up for you</title><style>${css}</style></head><body><main>`);
  out.push(`<header class="top">${logo ? `<img src="${logo}" alt="">` : ""}<div><h1>${esc(title)}</h1><div class="muted">What we set up for you, and what is still open</div></div></header>`);
  out.push(`<p class="lead">This page is the whole summary: you do not need to click through any screen. It lists what you asked for, how each number reaches Ziffr, who sees what, and what we still need from you. Wherever something is set up, a &ldquo;Change this&rdquo; link shows the exact screen (read-only in the Showcase).</p>`);
  out.push(`<h2 id="requirements">What you asked for</h2>${requirements(file, base)}`);
  out.push(`<h2 id="arrival">How your numbers arrive</h2><p>For each team: who sends the number, by which channel, and how often. Numbers Ziffr works out itself are listed after.</p>`);
  out.push(grouped(ws, (w, i) => `${flowDiagram(w)}${calculated(w, i, file, base)}`));
  out.push(`<h2 id="workflows">What happens to a number</h2>`);
  out.push(grouped(ws, (w, i) => workflowDiagram(w, base, file, i)) || `<p class="muted">No Workflow is set up.</p>`);
  out.push(`<h2 id="access">Who gets what</h2>`);
  out.push(grouped(ws, (w) => whoGetsWhat(w)));
  out.push(`<h2 id="numbers">Your numbers at a glance</h2><p class="muted">The made-up numbers of the Showcase, as they are built.</p>`);
  ws.slice(0, 4).forEach((w, i) => out.push(`<h3>${esc(w.name)}</h3>${metricCards(w, i, file, base)}`));
  if (ws.length > 4) out.push(`<p class="muted">and ${plural(ws.length - 4, "more Workspace")} set up the same way.</p>`);
  out.push(`<h2 id="suggestion">Our suggestion</h2>${suggestions(file, base)}`);
  out.push(`<h2 id="open">Still open</h2><p>Questions nobody could answer yet. Until they are answered, the Showcase uses the guess shown.</p>${stillOpen(file)}${nextSteps(file)}`);
  const m = file.meta;
  out.push(`<footer>Everything in this Showcase is made up: the company, the people, the numbers.${m && (m.author || m.version) ? ` Made by ${esc(m.author ?? "the author")}${m.version ? `, version ${esc(m.version)}` : ""}.` : ""}</footer></main></body></html>`);
  return out.join("\n");
}
