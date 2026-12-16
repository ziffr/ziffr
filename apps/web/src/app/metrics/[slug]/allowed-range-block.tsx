// A Metric's Allowed range on its page (GLOSSARY: Allowed range, Approval; spec 0107, #2583): the facts, and the block on the Settings tab.
// Shown to whoever sees the Metric's values, never to a Guest, and only while the range is on for people; it hides nothing on the charts.
import { hasRange, rangeOf, rangeWords, type AllowedRange } from "@ziffr/core/allowed-range";
import { noApproverFor } from "@ziffr/core/allowed-range-note";
import { ALLOWED_RANGE_ON_FOR_PEOPLE, countOutside } from "@ziffr/core/allowed-range-view";
import type { Metric } from "@ziffr/core/types";
import { Row, SettingsGroup } from "./settings-rows";

export type RangeFacts = { on: boolean; range: AllowedRange; outside: number; noApprover: boolean; /** What the Edit details form needs: set only for the owner while the range shows. */ forEdit?: { noApprover: boolean } };

/** What the page says about the range: whether it shows at all, the range, how many recorded values lie outside it and, for the owner, whether nobody else could approve. */
export async function rangeFacts(metric: Metric & { total?: unknown }, workspaceId: string, role: string, values: readonly { value: number }[], isOwner: boolean): Promise<RangeFacts> {
  const range = rangeOf(metric);
  const on = ALLOWED_RANGE_ON_FOR_PEOPLE && !metric.formula && !metric.total && role !== "guest";
  if (!on) return { on, range, outside: 0, noApprover: false };
  const noApprover = isOwner ? await noApproverFor(workspaceId, metric) : false;
  return { on, range, outside: countOutside(range, values), noApprover, forEdit: isOwner ? { noApprover } : undefined };
}

/** The read-only block: the range in words, how many values are outside it, and the owner's note when nobody else could approve. */
export function AllowedRangeGroup({ facts, isOwner }: { facts: RangeFacts; isOwner: boolean }) {
  if (!facts.on) return null;
  const set = hasRange(facts.range);
  return (
    <SettingsGroup title="Accepted values">
      <Row k="Accepted values" help="Use this to catch typing mistakes: a value outside it waits for someone's approval; nothing is lost or hidden. It is not the target.">
        {set ? rangeWords(facts.range) : <span className="text-muted-foreground">None.{isOwner ? " Set it with Edit details." : ""}</span>}
      </Row>
      {set && facts.outside > 0 && <Row k="Outside it">{facts.outside === 1 ? "1 recorded value is" : `${facts.outside} recorded values are`} outside the allowed range.</Row>}
      {isOwner && facts.noApprover && <Row k="Nobody to approve">A value you send outside the range has nobody else to ask. Share this Metric with someone who can approve.</Row>}
    </SettingsGroup>
  );
}
