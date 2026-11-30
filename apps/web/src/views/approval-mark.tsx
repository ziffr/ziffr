"use client";
// Approval and Lock marks (GLOSSARY: Approval, Lock): whether a value waits for Approval or is locked, wherever a
// value is shown.
import { Lock } from "lucide-react";
import type { CanvasData } from "@ziffr/core/types";

/** The mark itself on a value that waits for Approval, for pages that know the waiting periods without CanvasData. */
export function NotApprovedMark({ short }: { short?: boolean }) {
  return <span title="Not approved yet" className="rounded-[var(--radius-input)] border border-dashed border-[var(--color-accent-2)] widget-text-xs px-[0.334em] leading-[1.334] text-[var(--color-accent-2)]">{short ? "unapproved" : "not approved yet"}</span>;
}

/** The mark on a running total that is not final before its Due Date (GLOSSARY: Submission Rule). */
export function SoFarMark() {
  return <span title="A total so far: not final yet" className="rounded-[var(--radius-input)] border border-dashed border-[var(--color-accent-2)] widget-text-xs px-[0.334em] leading-[1.334] whitespace-nowrap text-[var(--color-accent-2)]">so far</span>;
}

/** Whether a value waits for Approval or is locked (GLOSSARY: Approval, Lock), wherever a value is shown. */
export function ApprovalMark({ data, metricId, period, through, short }: { data: CanvasData; metricId: number; period: string; through?: string; short?: boolean }) {
  // A span shown by a Display Period (`through` set) waits while any of its periods does; it is never one locked period.
  const waiting = (data.pending?.[metricId] ?? []).filter((p) => (through !== undefined ? p >= period && p <= through : p === period));
  if (waiting.length) return waiting.every((p) => data.soFar?.[metricId]?.includes(p)) ? <SoFarMark /> : <NotApprovedMark short={short} />;
  if (through === undefined && data.locked?.[metricId]?.includes(period)) return <Lock aria-label="Locked" className="size-[calc(0.75rem*var(--widget-scale,1))]" />;
  return null;
}
