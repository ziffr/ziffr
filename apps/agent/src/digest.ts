// Builds the digest, the cached system prompt of the Sales Agent: a hand-curated structure (what Ziffr is, concepts, plans,
// Packs, connectors, security and privacy, self-hosting) filled from allow-listed published docs, each file cut to a character
// budget so the whole stays inside 30 to 70k tokens (spec 0099 ticket 1). The structure is chosen by hand; the words are not.
import { stripComments } from "./chunks.ts";
import { isAllowed } from "./corpus.ts";

/** One part of the digest: a heading, an optional hand-written lead, and the files it draws from with their character budgets. */
export interface DigestSection {
  /** Section heading in the digest. */
  title: string;
  /** Short hand-written lead that tells the model what the section is for. */
  lead: string;
  /** Source files (repository-relative) with the most characters each may add. */
  files: ReadonlyArray<readonly [path: string, budgetChars: number]>;
}

/** Scales every file budget below. Measured 2026-12-09: the digest tokenises at about 2.8 characters a token, so the budgets
 * as written gave 89k tokens. Lowered from 0.72 to 0.66 on 2026-12-23, when the longer rewritten docs passed 70k: it lands near 65k
 * again (inside the 30-70k aim, far below the 100k line). */
const BUDGET_SCALE = 0.66;

/** The digest's structure. Every path must pass the allow-list (checked at build time and in a test). */
export const SECTIONS: readonly DigestSection[] = [
  { title: "What Ziffr is", lead: "Ziffr keeps the record of your numbers. Start here for any what-is-it question.", files: [
    ["docs/user-guide/01-what-ziffr-is.md", 6000], ["docs/user-guide/05-how-ziffr-works.md", 5000], ["docs/user-guide/02-getting-started.md", 9000],
    ["docs/user-guide/03-how-do-i.md", 3000]] },
  { title: "Concepts and words", lead: "The words Ziffr uses. Use these exact words in answers.", files: [
    ["docs/user-guide/04-concepts.md", 7000], ["docs/user-guide/08-object-types.md", 7000], ["docs/user-guide/90-words-in-ziffr.md", 9000], ["GLOSSARY.md", 16000]] },
  { title: "Metrics, dashboards, decks, analysis, workflows", lead: "What people do with their numbers.", files: [
    ["docs/user-guide/10-metrics.md", 6000], ["docs/user-guide/11-adding-values.md", 3000], ["docs/user-guide/12-managing-metrics.md", 3000],
    ["docs/user-guide/13-workflows.md", 6000], ["docs/user-guide/17-dashboards.md", 4000], ["docs/user-guide/18-findings-and-sharing.md", 2000],
    ["docs/user-guide/19-analyze.md", 5000], ["docs/user-guide/20-decks-and-themes.md", 5000], ["docs/user-guide/14-actions.md", 5000],
    ["docs/user-guide/21-release-lists.md", 4000], ["docs/user-guide/16-offered-metrics.md", 3000]] },
  { title: "Packs and templates", lead: "Ready-made sets of Metrics, dashboards and Workflows.", files: [
    ["docs/user-guide/07-templates.md", 6000], ["docs/user-guide/23-starter-kits.md", 10000], ["docs/guides/packs.md", 8000]] },
  { title: "Connecting systems and sending numbers in", lead: "Connectors, Feeds, the API and the chat apps.", files: [
    ["docs/user-guide/06-connecting.md", 7000], ["docs/user-guide/27-connections-and-data.md", 3000], ["docs/guides/connect-any-system.md", 6000], ["docs/guides/feeds.md", 6000], ["docs/guides/api.md", 4000],
    ["docs/guides/mcp.md", 5000], ["docs/guides/email.md", 3000], ["docs/guides/slack.md", 3000], ["docs/guides/teams.md", 3000],
    ["docs/guides/telegram.md", 2000], ["docs/guides/whatsapp.md", 2000], ["docs/guides/webhooks.md", 3000], ["docs/guides/github-feed.md", 2500]] },
  { title: "Ready-made connections (automations)", lead: "One entry per system Ziffr has a ready-made connection for.", files: [
    ["docs/automations/README.md", 3000], ["docs/automations/slack.md", 1500], ["docs/automations/asana.md", 1500], ["docs/automations/planner.md", 1500],
    ["docs/automations/todoist.md", 1500], ["docs/automations/google-tasks.md", 1500], ["docs/automations/microsoft-todo.md", 1500],
    ["docs/automations/hubspot-feed.md", 1800], ["docs/automations/stripe-feed.md", 1800], ["docs/automations/google-sheets-feed.md", 1800],
    ["docs/automations/excel-feed.md", 1800], ["docs/automations/bigquery-feed.md", 1800], ["docs/automations/snowflake-feed.md", 1800],
    ["docs/automations/servicenow-feed.md", 1800], ["docs/automations/zendesk-feed.md", 1800], ["docs/automations/netsuite-feed.md", 1800],
    ["docs/automations/zuora-feed.md", 1800],
    ["docs/automations/crm-forecast-feeds.md", 3000]] },
  { title: "Security, privacy and how numbers are kept", lead: "Who sees what, and how data is kept.", files: [
    ["docs/user-guide/31-how-your-numbers-are-kept.md", 7500], ["docs/user-guide/25-workspace-settings.md", 6000], ["docs/user-guide/26-members-and-access.md", 3000], ["docs/user-guide/28-your-settings.md", 4000]] },
  { title: "Plans and limits in the product", lead: "How limits show up in the product. Prices are NOT here: see the Plans block.", files: [
    ["docs/guides/usage.md", 4000], ["docs/user-guide/29-installation-settings.md", 5000]] },
  { title: "Self-hosting", lead: "Running Ziffr yourself.", files: [["docs/guides/self-hosting.md", 14000]] },
];

/** Cuts a markdown text to at most `budget` characters: every heading stays, the first paragraph of each section comes next,
 * then later paragraphs in reading order. Whatever is left out is named by its heading, so the model knows to search for it. */
export function condense(markdown: string, budget: number): string {
  if (markdown.length <= budget) return markdown.trim();
  type Sec = { heading: string; paras: string[] };
  const secs: Sec[] = [{ heading: "", paras: [] }];
  let fenced = false;
  let cur: string[] = [];
  const endPara = (): void => { if (cur.join("").trim()) secs[secs.length - 1].paras.push(cur.join("\n").trim()); cur = []; };
  for (const line of markdown.split("\n")) {
    if (line.startsWith("```")) fenced = !fenced;
    if (!fenced && /^#{1,4}\s/.test(line)) { endPara(); secs.push({ heading: line, paras: [] }); }
    else if (!fenced && line.trim() === "") endPara();
    else cur.push(line);
  }
  endPara();
  const take = secs.map((s) => ({ s, n: Math.min(1, s.paras.length) }));
  const clip = (p: string): string => (p.length > 500 ? `${p.slice(0, p.lastIndexOf("\n", 500) > 100 ? p.lastIndexOf("\n", 500) : 500)} ...` : p);
  const size = (): number => take.reduce((a, { s, n }) => a + s.heading.length + 2 + s.paras.slice(0, n).reduce((b, p) => b + clip(p).length + 2, 0), 0);
  // Pass 2: add whole paragraphs in reading order while they fit.
  const full = take.map(() => 0);
  let used = size();
  for (let i = 0; i < take.length && used < budget; i++) {
    for (let j = take[i].n; j < take[i].s.paras.length; j++) {
      const extra = take[i].s.paras[j].length + 2 - (j < take[i].n ? 0 : 0);
      if (used + extra > budget) break;
      used += extra; full[i]++;
    }
  }
  const out: string[] = [];
  let left = 0;
  take.forEach(({ s, n }, i) => {
    const shown = n + full[i];
    if (used > budget && out.join("\n\n").length > budget) { left++; return; }
    if (s.heading) out.push(s.heading);
    s.paras.slice(0, shown).forEach((p, j) => out.push(j < n && s.paras.length > shown ? clip(p) : p));
    if (shown < s.paras.length) out.push("(more in the docs: use search_docs)");
  });
  const text = out.join("\n\n");
  return (left ? `${text}\n\n(${left} further sections left out: use search_docs)` : text).slice(0, budget + 400);
}

/** The structured plans block, parsed from the pricing page (src/plans-page.ts). Prices come from here and nowhere else; a null
 * price means the agent must send the visitor to the pricing page (never a guess). */
export interface PlansBlock {
  /** Where the visitor sees the current prices. */
  pricingUrl: string;
  /** Terms that hold for every plan: trial, yearly discount, VAT, cancelling. */
  terms: string[];
  /** Plans, in order. Prices are per month or per year, in the currency; null when unknown. */
  plans: Array<{ name: string; pricePerMonth: number | null; pricePerYear: number | null; currency: string | null; limits: string[]; note: string }>;
  /** The pricing page's own questions and answers. */
  faq: Array<{ question: string; answer: string }>;
}

/** Writes the whole digest from a file reader (so tests can feed it fixtures). Throws if a source path is not allowed. */
export function buildDigest(read: (path: string) => string, plans: PlansBlock, faq: string, positioning = ""): string {
  const parts: string[] = [
    "# Ziffr knowledge digest",
    "This is everything you know about Ziffr. It comes only from Ziffr's published docs. Anything not here: use search_docs, or offer a person.",
  ];
  for (const sec of SECTIONS) {
    parts.push(`## ${sec.title}`, sec.lead);
    if (sec.title.startsWith("Plans")) parts.push("### Plans (structured, the only source of prices)", "```json", JSON.stringify(plans, null, 1), "```");
    for (const [path, budget] of sec.files) {
      if (!isAllowed(path)) throw new Error(`Digest source not allowed: ${path}`);
      parts.push(`### Source: ${path}`, condense(stripComments(read(path)), Math.round(budget * BUDGET_SCALE)));
    }
    // Hand-curated positioning (content/positioning.md) comes right after the first section, which holds "How Ziffr is different".
    if (sec === SECTIONS[0] && positioning.trim()) parts.push("## More on how Ziffr is different (curated)", positioning.trim());
  }
  parts.push("## Frequently asked", faq.trim());
  return `${parts.join("\n\n")}\n`;
}
