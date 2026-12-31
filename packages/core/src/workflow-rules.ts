// Workflow rules (GLOSSARY: Workflow, Due Date, Unusual Value). Pure: the editor, the metric page and the
// engine compute due dates and checks the same way.
import { addDays, isWeekend, parseISO } from "date-fns";
import { periodEnd, periodLabel, periodStart, shiftPeriod, type YearStart } from "./periods";
import type { AskingSchedule, Metric, Period, Profile, WorkflowConfig, WorkflowStep } from "./types";
import { formatChange } from "./format";
import { changeBeyond, changePct } from "./exact";
import { addDaysTo, nextAskingDay } from "./asking-schedule";
import type { NumberStyle } from "./number-style";
import { isoDay } from "./iso-day";


/** A date n working days later, skipping Saturdays and Sundays. */
export function addWorkingDays(date: string, n: number) {
  let d = parseISO(date);
  let left = n;
  while (left > 0) {
    d = addDays(d, 1);
    if (!isWeekend(d)) left--;
  }
  return isoDay(d);
}

/** The day a "Call a Webhook" step calls for a period that ends on `end` (spec 0148): `day` working days after that end,
 * or from the Due Date, before it when negative. */
export function callMoment(step: { from: "period_end" | "due"; day: number }, end: string, dueWorkingDays: number): string {
  const from = step.from === "due" ? addWorkingDays(end, Math.max(0, dueWorkingDays)) : end;
  if (step.day >= 0) return addWorkingDays(from, step.day);
  let d = parseISO(from);
  for (let left = -step.day; left > 0; ) {
    d = addDays(d, -1);
    if (!isWeekend(d)) left--;
  }
  return isoDay(d);
}

/** When a "Call a Webhook" step calls, in words. */
export function callWords(s: { from: "period_end" | "due"; day: number }): string {
  const days = `${Math.abs(s.day)} working day${Math.abs(s.day) === 1 ? "" : "s"}`;
  if (s.from === "period_end") return s.day ? `${days} after the period ends` : "When the period ends";
  return s.day ? `${days} ${s.day < 0 ? "before" : "after"} the due date` : "On the due date";
}

/** The Due Date offset of a new Workflow when none is given: the fewest working days after a period ends that puts the
 * Due Date after the first ask that follows that end, so a value is never due before Ziffr asks for it. The largest of
 * the next periods' offsets (period ends fall on changing weekdays), at most 30. No Asking Schedule asks every day. */
export function defaultDueWorkingDays(asking: AskingSchedule | null | undefined, period: Period): number {
  const days = asking?.days ?? { kind: "every_day" };
  let most = 0;
  // Which day this starts counting from changes nothing but for an every-n-days schedule, which has its own start.
  let start = periodStart(days.kind === "every_n_days" ? days.from : "2026-01-05", period, 1);
  for (let i = 0; i < 28; i++, start = shiftPeriod(start, period, 1)) {
    const end = periodEnd(start, period);
    const ask = nextAskingDay(days, addDaysTo(end, 1));
    if (!ask) continue;
    let n = 1;
    while (n < 30 && addWorkingDays(end, n) <= ask) n++;
    most = Math.max(most, n);
  }
  return most;
}

/** When a period's value must be in (GLOSSARY: Due Date). */
export const dueDate = (start: string, p: Period, cfg: WorkflowConfig) => addWorkingDays(periodEnd(start, p), Math.max(0, cfg.dueWorkingDays));

/** The period a workflow works on as of a day: the last one that has ended. */
export function workingPeriod(asOf: string, p: Period, yearStart: YearStart) {
  return shiftPeriod(periodStart(asOf, p, yearStart), p, -1);
}

/** Why a value is unusual, in words; empty when it is not (GLOSSARY: Unusual Value). */
export function unusualReasons(m: Metric, value: number, previous: number | undefined, previousPeriod: string | undefined, step: Extract<WorkflowStep, { type: "check" }>, yearStart: YearStart, style: NumberStyle, target?: { min: number | null; max: number | null }) {
  const out: string[] = [];
  // A Rating's Steps are never "unusual", and its Not applicable (-1) is no number to compare: no check on any path (spec 0122).
  if (m.kind === "rating") return out;
  const before = previousPeriod ? periodLabel(previousPeriod, m.period, yearStart) : "the period before";
  // Stryker disable next-line ConditionalExpression: changeBeyond is false without an earlier value (not a finite number), so this only keeps the types right.
  if (previous !== undefined && previous !== 0) {
    // The same change a Comparison shows, exact on the values' text (exact.ts), and compared with the step exactly:
    // a change of exactly the step is not unusual.
    const pct = changePct(value, previous)!;
    // A step below 0 % is taken as 0 %: an unchanged value is never unusual, whatever a Workflow holds.
    // Stryker disable next-line EqualityOperator: pct is 0 only for an unchanged value, which a step of 0 % or more (see the line above) never calls unusual.
    if (changeBeyond(value, previous, Math.max(0, step.changePct))) out.push(`${pct > 0 ? "up" : "down"} ${formatChange(pct, style, { signed: false })} on ${before}`);
  } else if (previous === 0 && value !== 0) {
    // Any change from 0 is an infinite share of it: always more than the step allows (spec 0022).
    // Stryker disable next-line EqualityOperator: the value is not 0 here, so `>` and `>=` never differ.
    out.push(`${value > 0 ? "up" : "down"} from 0 on ${before}`);
  }
  if (step.outsideTarget && target) {
    if (target.min !== null && value < target.min) out.push("below target");
    if (target.max !== null && value > target.max) out.push("above target");
  }
  return out;
}

/** A Workflow step in words, as the editor shows it. */
export function stepLabel(s: WorkflowStep, people: Profile[], groups: { id: number; name: string }[] = [], dashboards: { id: number; name: string }[] = []) {
  // Someone the viewer may not be shown is "someone", never their id.
  const name = (id: string) => people.find((p) => p.id === id)?.name.split(" ")[0] ?? "someone";
  switch (s.type) {
    case "remind": return `Remind the submitter ${s.daysBefore} day${s.daysBefore === 1 ? "" : "s"} before the due date`;
    case "escalate": return `${s.daysAfter ? `${s.daysAfter} day${s.daysAfter === 1 ? "" : "s"} after` : "On"} the due date, if still missing: ${s.to === "stand-in" ? "ask the stand-in" : "tell the metric owner"}`;
    case "check": return `Unusual if it changes more than ${s.changePct} %${s.outsideTarget ? " or falls outside the target" : ""}`;
    case "approve": return s.approvers.length ? `${s.values === "every" ? "Every value" : "Unusual values"} approved by ${s.approvers.map(name).join(", then ")}; when nobody else can, ${s.nobodyElse === "count" ? "it counts without approval" : "the submitter checks it"}` : "Approval, nobody chosen yet";
    case "tell": return `Tell ${s.people.length || s.groups.length || s.webhooks?.length ? [...s.people.map(name), ...s.groups.map((g) => groups.find((x) => x.id === g)?.name ?? "a Group"), ...(s.webhooks?.length ? [`${s.webhooks.length} Webhook${s.webhooks.length === 1 ? "" : "s"}`] : [])].join(", ") : "nobody yet"} when ${tellWords(s.condition)}`;
    case "publish": return s.lock ? "Publish and lock the period" : "Publish";
    case "checklist": {
      const words = s.text ? `“${s.text.length > 60 ? `${s.text.slice(0, 60).trimEnd()}…` : s.text}”` : "a checklist item";
      if (s.kind === "tick") return `${s.dueWorkingDays ? `${s.dueWorkingDays} working day${s.dueWorkingDays === 1 ? "" : "s"} after the period` : "At the end of the period"}: ${s.assignee ? name(s.assignee) : "nobody yet"} ticks off ${words}`;
      const who = [...s.people.map(name), ...s.groups.map((g) => groups.find((x) => x.id === g)?.name ?? "a Group")];
      return `${s.day} working day${s.day === 1 ? "" : "s"} after the period: tell ${who.length ? who.join(", ") : "the people chosen"} ${words}`;
    }
    case "call_webhook": return `${callWords(s)}: call ${!s.webhooks ? "a Webhook" : s.webhooks.length ? `${s.webhooks.length} Webhook${s.webhooks.length === 1 ? "" : "s"}` : "no Webhook yet"}${s.name ? ` (${s.name})` : ""}`;
    case "send_snapshot": {
      // The dashboard is named only when the viewer may open it (the page is given those); otherwise it is "a dashboard".
      const who = [...s.people.map(name), ...s.groups.map((g) => groups.find((x) => x.id === g)?.name ?? "a Group")];
      const day = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"][(s.when?.weekday ?? 0) - 1];
      const missing = s.sendAnyway ? `; with something missing, on working day ${s.sendAnyway} after the period` : "";
      return `${day ? `On ${day} at ${s.when!.time}, once everything is in,` : "When everything is in,"} send the period's Closing Snapshot of ${dashboards.find((d) => d.id === s.dashboardId)?.name ?? "a dashboard"} to ${who.length ? who.join(", ") : "nobody yet"}${missing}`;
    }
  }
}

/** The two Tell conditions that wait for the value itself (issue #3510), as a stored step carries them; null for any other. */
export function arrivalKind(s: { condition?: unknown }): "value_arrives" | "all_values_in" | null {
  const kind = (s.condition as { kind?: unknown } | null | undefined)?.kind;
  return kind === "value_arrives" || kind === "all_values_in" ? kind : null;
}

/** A Tell step's condition in words: "a value reaches 80 % of its target". */
function tellWords(c: Extract<WorkflowStep, { type: "tell" }>["condition"]): string {
  switch (c.kind) {
    case "share_of_target": return `a value reaches ${c.share} % of its target`;
    case "at_or_above": return `a value reaches ${c.value}`;
    case "below": return `a value falls below ${c.value}`;
    case "changed_more": return `a value changes more than ${c.share} % on the period before`;
    case "value_arrives": return "a value arrives";
    case "all_values_in": return "all values are in";
  }
}

/** The short name of each kind of Workflow step. */
export const STEP_TITLE: Record<WorkflowStep["type"], string> = { remind: "Remind", escalate: "Escalate", check: "Check", approve: "Approve", tell: "Tell", publish: "Publish", checklist: "Checklist item", send_snapshot: "Send Snapshot", call_webhook: "Call a Webhook" };
