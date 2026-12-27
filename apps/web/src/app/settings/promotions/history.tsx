"use client";

// Promotions (spec 0136): what was promoted from and into this Workspace, and Undo for those that came in. A part the
// person may not see has no name here.
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import type { PromotionRecord } from "@ziffr/ee-promotion";
import { SettingsSection } from "@/components/page-templates";
import { Button } from "@/components/ui/button";
import { NativeCheckbox } from "@/components/ui/native-checkbox";
import { isActionError, shown } from "@/lib/action-error";
import { undoAction, type NeedsConfirm } from "./actions";
import { KIND_WORDS } from "./words";

/** One Promotion with its Undo: asked twice, and ticked where more people would see something. */
function Row({ record }: { record: PromotionRecord }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [asking, setAsking] = useState(false);
  const [confirms, setConfirms] = useState<NeedsConfirm[]>([]);
  const [confirmed, setConfirmed] = useState<Set<string>>(new Set());
  const [left, setLeft] = useState<{ skipped: string[]; archived: string[] } | null>(null);
  // A part Undo took away has no name here any more, so it is counted with the hidden ones and neither is claimed.
  const named = record.parts.flatMap((p) => (p.name === null ? [] : [`${p.name} (${KIND_WORDS[p.kind]})`]));
  const rest = record.parts.length - named.length;
  const names = rest ? [...named, `${rest} ${rest === 1 ? "part that is" : "parts that are"} gone or hidden from you`] : named;

  const undo = () => start(async () => {
    try {
      const answer = await undoAction(record.id, { open: confirmed.has("open"), reveal: confirmed.has("reveal") });
      if ("confirm" in answer) {
        setConfirms((before) => [...before.filter((c) => c.confirm !== answer.confirm), answer]);
      } else if (isActionError(answer)) {
        toast.error(answer.error);
      } else {
        setLeft(answer);
        setAsking(false);
        toast.success("Undone.");
        router.refresh();
      }
    } catch (e) {
      toast.error(shown(e));
    }
  });

  return (
    <li className="flex flex-col gap-1 py-3 text-sm">
      <p className="break-words">
        <span className="font-medium">{record.direction === "in" ? "From" : "Into"} {record.other ?? "another Workspace"}</span>
        {", "}<time dateTime={record.at}>{record.at.slice(0, 10)}</time>{record.by ? `, by ${record.by}` : ""}{record.undoneAt ? " (undone)" : ""}
      </p>
      <p className="break-words text-muted-foreground">{names.join(", ")}</p>
      {record.undoable && !asking && <Button variant="outline" className="self-start max-md:min-h-11" onClick={() => setAsking(true)}>Undo</Button>}
      {record.direction === "out" && !record.undoneAt && <p className="text-muted-foreground">Undo it in that Workspace.</p>}
      {asking && record.undoable && (
        <div className="flex flex-col gap-2">
          <p>Definitions go back to how they were. A new Metric with values is archived, not deleted. What changed since is left alone.</p>
          {confirms.map((c) => (
            <label key={c.confirm} className="flex min-h-11 items-center gap-3">
              <NativeCheckbox checked={confirmed.has(c.confirm)} onChange={(e) => setConfirmed((before) => {
                const next = new Set(before);
                if (e.target.checked) next.add(c.confirm);
                else next.delete(c.confirm);
                return next;
              })} />
              <span>{c.error}</span>
            </label>
          ))}
          <div className="flex flex-wrap gap-2">
            <Button className="max-md:min-h-11" disabled={pending} onClick={undo}>{pending ? "Undoing…" : "Undo this Promotion"}</Button>
            <Button variant="outline" className="max-md:min-h-11" disabled={pending} onClick={() => setAsking(false)}>Keep it</Button>
          </div>
        </div>
      )}
      {left && left.archived.length > 0 && <p>Archived: {left.archived.join(", ")}</p>}
      {left && left.skipped.length > 0 && <ul className="list-disc pl-5">{left.skipped.map((s, i) => <li key={i}>{s}</li>)}</ul>}
    </li>
  );
}

/** The history, newest first. */
export function History({ records }: { records: PromotionRecord[] }) {
  return (
    <SettingsSection title="History" description="The last Promotions from and into this Workspace.">
      {records.length === 0 ? <p className="text-sm text-muted-foreground">Nothing has been promoted yet.</p> : (
        <ul className="flex flex-col divide-y">{records.map((r) => <Row key={r.id} record={r} />)}</ul>
      )}
    </SettingsSection>
  );
}
