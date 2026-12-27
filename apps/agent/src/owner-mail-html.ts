// The HTML parts of the owner's mails (spec 0099): daily summary, instant new-lead mail and burn alert, in Ziffr's look (mail-layout.ts). The plain
// text of each mail stays the fallback and is built elsewhere. Visitor text (address, note, consent id) is escaped and bounded; the Reply link is
// only made for a plain address. Dollars and counts only otherwise.
import { esc, card, figureTable, label, note, ownerMailPage, para, button } from "./mail-layout.ts";
import type { CostFigures } from "./spend.ts";

/** One lead as the mails show it; `kind` is the address type from the lead row. */
export interface LeadView { ts: number; purpose: string; email: string; kind: string | null; consentId: string | null; note: string; language: string | null; when: string }

const money = (n: number): string => `$${n.toFixed(2)}`;
const pct = (a: number, b: number): number => (b > 0 ? Math.round((a / b) * 100) : 0);

/** A mailto link for a plain-looking address, else null. */
function replyHref(email: string, subject = "Re: your message in the Ziffr chat"): string | null {
  if (!/^[A-Za-z0-9._%+'-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(email)) return null;
  return `mailto:${encodeURIComponent(email).replace(/%40/g, "@")}?subject=${encodeURIComponent(subject)}`;
}

/** One lead as a compact card: who, what they asked, consent, time, Reply. The caller has already cut every text to a single bounded line. */
function leadCard(l: LeadView): string {
  const domain = l.email.split("@").pop() ?? "";
  const title = l.kind === "business" && domain ? domain : l.kind === "free_mail" ? "Private address" : "New lead";
  const kind = l.kind === "business" ? "business address" : l.kind === "free_mail" ? "free mail address" : "address type unknown";
  const ask = l.purpose === "business" ? "Asked about a paid plan" : l.purpose === "stay_in_touch" ? "Agreed to stay in touch" : "Asked for a follow-up";
  const consent = l.purpose === "stay_in_touch" ? `Yes${l.consentId ? ` (sentence ${esc(l.consentId)})` : ""}` : "No, follow-up only";
  const href = replyHref(l.email);
  const rows: Array<[string, string]> = [["Address", `${esc(l.email)} <span class="muted" style="color:#625f55;font-weight:400">(${kind})</span>`], ["Asked", esc(ask)], ["Consent", consent], ["Time", esc(l.when)]];
  if (l.language) rows.push(["Language", esc(l.language)]);
  if (l.note) rows.push(["Message", esc(l.note)]);
  return card(`<p class="ink" style="margin:0 0 6px;font-size:17px;font-weight:700;color:#1c1b18">${esc(title)}</p>${figureTable(rows)}${href ? button(href, "Reply") : ""}`);
}

/** The mail to sales for one contact-form message. The caller has already cut every text to a single bounded line. */
export function contactHtml(c: { name: string; company: string; email: string; people: string; plan: string; message: string; when: string }): string {
  const rows: Array<[string, string]> = [["Name", esc(c.name)], ["Company", esc(c.company)], ["Email", esc(c.email)]];
  if (c.plan) rows.push(["Plan", esc(c.plan)]);
  if (c.people) rows.push(["People", esc(c.people)]);
  rows.push(["Time", esc(c.when)]);
  if (c.message) rows.push(["Message", esc(c.message)]);
  const href = replyHref(c.email, c.plan ? `Ziffr ${c.plan}` : "Ziffr plans");
  return ownerMailPage("A plan enquiry", para(`Someone asked about ${c.plan ? `the ${esc(c.plan)} plan` : "a plan"} on ziffr.net.`) + card(figureTable(rows) + (href ? button(href, "Reply") : "")), "Sent by the Ziffr Sales Agent notify service. It never writes to visitors.");
}

/** The spend table; `credits` shows only when a balance is set. */
function spendSection(spentYesterday: number, capUsd: number, f: CostFigures): string {
  const rows: Array<[string, string]> = [
    ["Yesterday", `${money(spentYesterday)} of ${money(capUsd)} (${pct(spentYesterday, capUsd)}%), ${f.yesterdayChats} chat${f.yesterdayChats === 1 ? "" : "s"}, ${f.yesterdayCalls} model call${f.yesterdayCalls === 1 ? "" : "s"}`],
    ["Today so far", `${money(f.todayUsd)} (${pct(f.todayUsd, capUsd)}% of the daily cap)`],
    ["Month to date", money(f.monthUsd)], ["Total since start", money(f.totalUsd)],
    ["Average per chat", f.allChats ? `${money(f.totalUsd / f.allChats)} (${f.allChats} chat${f.allChats === 1 ? "" : "s"})` : "no chats yet"]];
  if (f.creditsLeft !== null) rows.push(["Estimated credits left", money(f.creditsLeft)]);
  return label("Chat spend") + figureTable(rows) + (f.lowCreditUsd !== null ? note(`<strong>Low credit.</strong> The estimate is below ${money(f.lowCreditUsd)}; top up in the Anthropic Console.`) : "");
}

/** The daily summary page. `alerts` are the sentences about caps and the kill switch, `attention` marks the ones that stopped the chat. */
export function digestHtml(a: { title: string; intro: string; leads: LeadView[]; more: number; spend?: { spentYesterday: number; capUsd: number; figures: CostFigures | undefined; alerts: Array<{ text: string; stopped: boolean }> } }): string {
  const parts = [para(esc(a.intro))];
  if (a.spend) {
    for (const al of a.spend.alerts) parts.push(note(`${al.stopped ? "<strong>Attention.</strong> " : ""}${esc(al.text)}`));
    if (a.spend.figures) parts.push(spendSection(a.spend.spentYesterday, a.spend.capUsd, a.spend.figures));
  }
  if (a.leads.length) parts.push(label(a.leads.length === 1 ? "The lead" : "The leads"), a.leads.map(leadCard).join(""));
  if (a.more > 0) parts.push(para(esc(`${a.more} more new lead(s) are not listed here; they will come in the next summary.`)));
  return ownerMailPage(a.title, parts.join("\n"), "Sent by the Ziffr Sales Agent service. It never writes to visitors itself.");
}

/** The instant mail for one new lead. */
export function instantHtml(l: LeadView): string {
  return ownerMailPage("A new lead in the Ziffr chat", para("Someone just left an address in the chat.") + leadCard(l) + para(`<span class="muted" style="font-size:14px;color:#625f55">The daily summary will still list this lead.</span>`), "Sent by the Ziffr Sales Agent notify service. It never writes to visitors.");
}

/** The burn alert page: what happened, as a clear note, and how to switch the chat off. */
export function burnAlertHtml(why: string, capUsd: number): string {
  const cmd = (c: string): string => `<p style="margin:0 0 12px;padding:10px 12px;border-radius:8px;background:#f4f3ef;font:13px/1.4 ui-monospace,Menlo,Consolas,monospace;color:#1c1b18" class="inner ink">${esc(c)}</p>`;
  return ownerMailPage("The Ziffr chat is spending fast", note(`<strong>${esc(why)}</strong>`) + label("Switch the chat off now (no restart needed)") + cmd("docker exec ziffr-agent-agent-1 touch /data/OFF")
    + label("Switch it on again") + cmd("docker exec ziffr-agent-agent-1 rm /data/OFF")
    + para(esc(`The daily cap of ${money(capUsd)} stops the chat anyway; it then shows the hand-off instead of answering.`)), "You get at most one mail per reason every 6 hours. Sent by the Ziffr Sales Agent notify service.");
}
