// `showcase handover` (GLOSSARY: Showcase File): the customer-facing document, rendered from the checked file only. It is NOT the
// internal brief: it never prints a seed, a comment, `meta.note`, a workaround or any sales intent, because it reads only the
// parts of the file a customer may see (people, Metric names and channels, the tour the author wrote for them). Pure.
import { formulaOfferedRefs, type ExpandedShowcase } from "./format.js";

const DISCLAIMER = "_Everything in this document and in the Workspaces it describes is invented: the company, the people, the numbers. Nothing here is real._";
const CHANNEL: Record<string, string> = { mail: "an email reply", slack: "Slack", web_form: "a web form", api: "a system sending it in", telegram: "Telegram", teams: "Microsoft Teams", import: "a spreadsheet import" };
const SEES: Record<string, string> = {
  owner: "everything in the Workspace, and who may see what",
  admin: "everything in the Workspace",
  member: "their own Metrics and what is shared with them",
  guest: "only what is shared with them, nothing else",
};
const PERSON_CAP = 12;
const NAMES_CAP = 12;

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
/** Text that goes into a table cell: no line breaks, no pipes. */
const cell = (s: string) => s.replace(/\s+/g, " ").replace(/\|/g, "/");

/** The handover document as markdown lines. */
export function handover(file: ExpandedShowcase): string[] {
  const title = file.meta?.name ?? file.organisation.name;
  const ws = file.workspaces;
  const out: string[] = [`# ${cell(title)}: a guided look`, "", DISCLAIMER, ""];

  out.push("## What you are looking at", "", DISCLAIMER, "");
  out.push(`${cell(file.organisation.name)} is a made-up company in your sector, set up in Ziffr so you can look around a finished example before you set up your own. It has ${plural(ws.length, "Workspace")}: ${ws.slice(0, 8).map((w) => cell(w.name)).join(", ")}${ws.length > 8 ? `, and ${ws.length - 8} more` : ""}. A Workspace is one place where a team keeps its numbers (Metrics) and decides who sees what.`, "");

  out.push("## How to look around", "", DISCLAIMER, "");
  out.push("You get a sign-in link for each person below, with this document. Each link opens once; open it in a private window to be that person. Compare what two different people see: that is the point of Ziffr.", "");
  for (const w of ws) {
    const people = w.people ?? [];
    if (people.length === 0) continue;
    out.push(`### ${cell(w.name)}`, "", "| Person | Role | What they see |", "| --- | --- | --- |");
    for (const p of people.slice(0, PERSON_CAP)) out.push(`| ${cell(p.name)} | ${p.role} | ${SEES[p.role] ?? "what is shared with them"} |`);
    if (people.length > PERSON_CAP) out.push(`| and ${people.length - PERSON_CAP} more | | |`);
    out.push("");
  }
  const tour = file.meta?.tour;
  if (tour?.length) {
    out.push("### A guided tour", "");
    tour.forEach((s, i) => out.push(`${i + 1}. **${cell(s.title)}.** ${cell(s.text)}`));
    out.push("");
  }

  out.push("## What each number would be in your company", "", DISCLAIMER, "");
  out.push("Each Metric below is listed with the way its value reaches Ziffr. In your company the same number would come from the person or system that already knows it.", "");
  for (const w of ws) {
    const byChannel = new Map<string, string[]>();
    for (const m of w.metrics) {
      const channel = m.formula ? (formulaOfferedRefs(m.formula).length ? "calculated by Ziffr from other Metrics, including numbers offered by another Workspace" : "calculated by Ziffr from other Metrics") : CHANNEL[m.source ?? "web_form"] ?? "a web form";
      byChannel.set(channel, [...(byChannel.get(channel) ?? []), m.name ?? m.key ?? m.id ?? "a Metric"]);
    }
    if (byChannel.size === 0) continue;
    out.push(`### ${cell(w.name)}`, "");
    for (const [channel, names] of byChannel) out.push(`- Comes from ${channel} (${plural(names.length, "Metric")}): ${names.slice(0, NAMES_CAP).map(cell).join(", ")}${names.length > NAMES_CAP ? `, and ${names.length - NAMES_CAP} more` : ""}.`);
    out.push("");
  }

  out.push("## What setting up the real Ziffr would involve", "", DISCLAIMER, "");
  out.push(
    "- You name the numbers that matter to you, and who knows each one. Most teams start with ten.",
    "- For each number, you choose where it comes from: Ziffr asks a person by the channel they already use (email, Slack, Teams, Telegram or a web form), or a system or spreadsheet sends it in.",
    "- Each Metric has an Owner, who decides who sees it. People outside your company can be invited as Guests and see only what you share with them.",
    "- Dashboards and Decks are built from those numbers; nothing is sent to anyone until you decide.",
    "",
  );
  out.push("## Next steps", "", DISCLAIMER, "");
  out.push("1. Look around as two or three of the people above.", "2. Write down the five numbers you most want in one place, and who knows each one.", "3. Tell whoever sent you this document; the first Workspace is set up from that list.", "");

  const m = file.meta;
  if (m && (m.author || m.licence || m.version)) {
    out.push("## About this document", "", DISCLAIMER, "");
    out.push(`Made by ${cell(m.author ?? "the author")}${m.version ? `, version ${cell(m.version)}` : ""}${m.licence ? `, licence ${cell(m.licence)}` : ""}.`, "");
  }
  return out;
}
