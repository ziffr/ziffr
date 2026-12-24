"use client";

// Promotions (spec 0136; GLOSSARY: Promotion): the preview and the choices before applying. Ticking a part ticks what it
// needs; nothing is written until Apply, which the server checks again against the preview's token.
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
// Types only from the package: its values would pull the server's core into the browser.
import type { Applied, PartRef, PreviewPart, PromotionKind, PromotionPreview } from "@ziffr/ee-promotion";
import { switchWorkspace } from "@/app/auth-actions";
import { SettingsSection } from "@/components/page-templates";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { NativeCheckbox } from "@/components/ui/native-checkbox";
import { NativeSelect } from "@/components/ui/native-select";
import { isActionError, shown, unwrap } from "@/lib/action-error";
import { told } from "@/lib/action-toast";
import { applyAction, pairAction, unpairAction, type NeedsConfirm } from "./actions";
import { fieldWords, KIND_HEADINGS, KIND_WORDS, STATUS_WORDS, valueWords } from "./words";

const key = (kind: string, id: string) => `${kind}:${id}`;
const toRef = (k: string): PartRef => ({ kind: k.slice(0, k.indexOf(":")) as PromotionKind, id: k.slice(k.indexOf(":") + 1) });

/** A tick with its words, large enough for a finger. */
function Tick({ checked, onChange, disabled, children }: { checked: boolean; onChange: (v: boolean) => void; disabled?: boolean; children: React.ReactNode }) {
  return (
    <label className="flex min-h-11 items-center gap-3 text-sm">
      <NativeCheckbox checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span className="min-w-0 break-words">{children}</span>
    </label>
  );
}

const toggled = (set: Set<string>, k: string, on: boolean) => {
  const next = new Set(set);
  if (on) next.add(k);
  else next.delete(k);
  return next;
};

/** The preview of one target, with the person's choices. */
export function PromoteForm({ preview, owners, first }: { preview: PromotionPreview; owners: { id: string; name: string }[]; first: string | null }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [ticked, setTicked] = useState<Set<string>>(() => new Set(first ? [first] : []));
  const [taken, setTaken] = useState<Set<string>>(new Set());
  const [accepted, setAccepted] = useState<Set<string>>(new Set());
  const [archive, setArchive] = useState<Set<string>>(new Set());
  const [confirms, setConfirms] = useState<NeedsConfirm[]>([]);
  const [confirmed, setConfirmed] = useState<Set<string>>(new Set());
  const [ownerId, setOwnerId] = useState(owners[0]?.id ?? "");
  const [result, setResult] = useState<Applied | null>(null);
  const to = preview.target;

  // A tick that lets something through was given for what was shown: a new comparison asks again.
  const forgetConsent = () => {
    setTaken(new Set());
    setAccepted(new Set());
    setConfirms([]);
    setConfirmed(new Set());
  };
  const [judgedToken, setJudgedToken] = useState(preview.token);
  if (judgedToken !== preview.token) {
    setJudgedToken(preview.token);
    forgetConsent();
  }

  // What the ticked parts need, directly or through others, and who needs each.
  const parts = new Map(preview.parts.map((p) => [key(p.kind, p.sourceId), p]));
  const neededBy = new Map<string, Set<string>>();
  const chosen = new Set([...ticked].filter((k) => parts.has(k)));
  const queue = [...chosen];
  while (queue.length) {
    const part = parts.get(queue.shift()!)!;
    for (const need of part.needs) {
      const k = key(need.kind, need.id);
      if (!parts.has(k)) continue;
      neededBy.set(k, (neededBy.get(k) ?? new Set<string>()).add(part.name));
      if (!chosen.has(k)) {
        chosen.add(k);
        queue.push(k);
      }
    }
  }

  const judged = (k: string, p: PreviewPart) => (taken.has(k) && p.takingSource ? p.takingSource : p);
  const unaccepted = [...chosen].filter((k) => judged(k, parts.get(k)!).breaking.length && !accepted.has(k));
  const refused = [...chosen].filter((k) => judged(k, parts.get(k)!).refusals.length);
  const newParts = [...chosen].map((k) => parts.get(k)!).filter((p) => p.status === "new").map((p) => p.sourceId);
  const nothing = !chosen.size && !archive.size;

  const run = (work: () => Promise<void>) => start(async () => {
    try {
      await work();
    } catch (e) {
      toast.error(shown(e));
    }
  });

  const pair = (pairs: { kind: PromotionKind; sourceId: string; targetId: string }[]) => run(async () => {
    unwrap(await pairAction(to.id, pairs.map(({ kind, sourceId, targetId }) => ({ kind, sourceId, targetId }))));
    toast.success("Paired.");
    router.refresh();
  });

  const unpair = (p: PreviewPart) => run(async () => {
    unwrap(await unpairAction(to.id, p.kind, p.targetId!));
    toast.success("Unpaired.");
    router.refresh();
  });

  const apply = () => run(async () => {
    const refsOf = (kind: "open" | "reveal") => confirms.filter((c) => c.confirm === kind && c.part && confirmed.has(key(c.part.kind, c.part.id) + c.confirm)).map((c) => c.part!);
    const answer = await applyAction({
      targetWorkspaceId: to.id, token: preview.token, parts: [...chosen].map(toRef),
      acceptBreaking: [...chosen].filter((k) => accepted.has(k)).map(toRef), takeSource: [...chosen].filter((k) => taken.has(k)).map(toRef),
      ownerId, newParts, confirmOpen: refsOf("open"), confirmReveal: refsOf("reveal"), archive: [...archive].map(toRef),
    });
    if ("confirm" in answer) {
      setConfirms((before) => [...before.filter((c) => c.confirm !== answer.confirm || c.part?.kind !== answer.part?.kind || c.part?.id !== answer.part?.id), answer]);
      toast.error(answer.error);
      return;
    }
    if (isActionError(answer)) {
      toast.error(answer.error);
      // The preview may be out of date: compare again.
      router.refresh();
      return;
    }
    setResult(answer);
    setTicked(new Set());
    setArchive(new Set());
    forgetConsent();
    router.refresh();
  });

  return (
    <div className="flex flex-col gap-4">
      {result && (
        <SettingsSection title={`Promoted into ${to.name}`} description="To undo it, open Promotions in that Workspace.">
          {(["created", "updated", "archived"] as const).map((what) => result[what].length > 0 && (
            <p key={what} className="text-sm break-words">{what === "created" ? "Made" : what === "updated" ? "Updated" : "Archived"}: {result[what].map((p) => `${p.name} (${KIND_WORDS[p.kind]})`).join(", ")}</p>
          ))}
          {result.todo.length > 0 && (
            <div className="text-sm">
              <p className="font-medium">Still to do there</p>
              <ul className="list-disc pl-5">{result.todo.map((t, i) => <li key={i} className="break-words">{t}</li>)}</ul>
            </div>
          )}
          <Button variant="outline" className="self-start max-md:min-h-11" disabled={pending} onClick={() => start(async () => { told(await switchWorkspace(to.id)); })}>Open {to.name}</Button>
        </SettingsSection>
      )}

      {(preview.settings.length > 0 || preview.hidden.source > 0 || preview.hidden.target > 0) && (
        <SettingsSection title="Before you start">
          {preview.settings.map((s) => <p key={s.setting} className="text-sm">{s.label} differs: {valueWords(s.source)} here, {valueWords(s.target)} in {to.name}.</p>)}
          {preview.hidden.source > 0 && <p className="text-sm">{preview.hidden.source} here are hidden from you and are not listed.</p>}
          {preview.hidden.target > 0 && <p className="text-sm">{preview.hidden.target} in {to.name} are hidden from you and are not listed.</p>}
        </SettingsSection>
      )}

      {preview.proposedPairs.length > 0 && (
        <SettingsSection title="Same names in both" description="Pair two parts when they are the same thing, so that Ziffr updates the one there and does not make a second one.">
          {preview.proposedPairs.map((p) => (
            <div key={key(p.kind, p.sourceId) + p.targetId} className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <span className="min-w-0 break-words">{p.name} <span className="text-muted-foreground">({KIND_HEADINGS[p.kind]})</span></span>
              <Button variant="outline" className="max-md:min-h-11" disabled={pending} onClick={() => pair([p])}>Pair</Button>
            </div>
          ))}
          {preview.proposedPairs.length > 1 && <Button variant="outline" className="self-start max-md:min-h-11" disabled={pending} onClick={() => pair(preview.proposedPairs)}>Pair all</Button>}
        </SettingsSection>
      )}

      {(Object.keys(KIND_HEADINGS) as PromotionKind[]).map((kind) => {
        const listed = preview.parts.filter((p) => p.kind === kind);
        if (!listed.length) return null;
        const free = preview.unpaired.filter((t) => t.kind === kind);
        return (
          <SettingsSection key={kind} title={KIND_HEADINGS[kind]}>
            <ul className="flex flex-col divide-y">
              {listed.map((p) => {
                const k = key(p.kind, p.sourceId);
                const needs = neededBy.get(k);
                const judge = judged(k, p);
                const on = chosen.has(k);
                const takeable = p.takingSource || p.changes.some((c) => !c.defaultTake);
                return (
                  <li key={k} className="flex flex-col gap-1 py-2">
                    <div className="flex items-center justify-between gap-2">
                      <Tick checked={on} disabled={!!needs || (!on && (p.status === "refused" || p.refusals.length > 0))} onChange={(v) => setTicked(toggled(ticked, k, v))}>{p.name}</Tick>
                      <Badge variant={p.status === "same" ? "outline" : "secondary"} className="shrink-0">{STATUS_WORDS[p.status]}</Badge>
                    </div>
                    <div className="flex flex-col gap-1 pl-7 text-sm">
                      {needs && <p className="text-muted-foreground">Needed by {[...needs].join(", ")}{p.status === "same" ? ", already the same there" : ""}.</p>}
                      {judge.refusals.map((r) => <p key={r} className="text-destructive">{r}</p>)}
                      {p.warnings.map((w) => <p key={w}>{w}</p>)}
                      {p.changes.length > 0 && p.status !== "new" && (
                        <details>
                          <summary className="flex min-h-11 cursor-pointer items-center text-muted-foreground md:min-h-0">What differs</summary>
                          <dl className="flex flex-col gap-2 py-1">
                            {p.changes.map((c, i) => (
                              <div key={i} className="break-words">
                                <dt className="font-medium">{fieldWords(c.field)}{c.item ? ` (${c.item})` : ""}{!c.defaultTake && <span className="font-normal text-muted-foreground"> changed there</span>}</dt>
                                <dd>Was: {valueWords(c.was)}</dd>
                                <dd>Now: {valueWords(c.now)}</dd>
                              </div>
                            ))}
                          </dl>
                        </details>
                      )}
                      {on && takeable && <Tick checked={taken.has(k)} onChange={(v) => setTaken(toggled(taken, k, v))}>Also replace what was changed in {to.name}</Tick>}
                      {on && judge.breaking.length > 0 && (
                        <Tick checked={accepted.has(k)} onChange={(v) => setAccepted(toggled(accepted, k, v))}>{judge.breaking.map((b) => b.sentence).join(" ")} Change it anyway.</Tick>
                      )}
                      {confirms.filter((c) => c.part && key(c.part.kind, c.part.id) === k).map((c) => (
                        <Tick key={c.confirm} checked={confirmed.has(k + c.confirm)} onChange={(v) => setConfirmed(toggled(confirmed, k + c.confirm, v))}>{c.error}</Tick>
                      ))}
                      {p.status === "new" && free.length > 0 && (
                        <Field>
                          <FieldLabel htmlFor={`pair-${k}`} className="font-normal text-muted-foreground">Or update one that is there</FieldLabel>
                          <NativeSelect id={`pair-${k}`} value="" disabled={pending} onChange={(e) => pair([{ kind: p.kind, sourceId: p.sourceId, targetId: e.target.value }])}>
                            <option value="">Make a new one</option>
                            {free.map((t) => <option key={t.targetId} value={t.targetId}>{t.name}</option>)}
                          </NativeSelect>
                        </Field>
                      )}
                      {p.targetId && <Button variant="link" className="self-start px-0 max-md:min-h-11" disabled={pending} onClick={() => unpair(p)}>Unpair</Button>}
                    </div>
                  </li>
                );
              })}
            </ul>
          </SettingsSection>
        );
      })}

      {preview.noLongerInSource.length > 0 && (
        <SettingsSection title="No longer in this Workspace" description={`Promoted before, now gone or archived here. Tick a Metric to archive it in ${to.name}.`}>
          {preview.noLongerInSource.map((p) => p.kind === "metric" ? (
            <Tick key={key(p.kind, p.targetId)} checked={archive.has(key(p.kind, p.targetId))} onChange={(v) => setArchive(toggled(archive, key(p.kind, p.targetId), v))}>Archive {p.name}</Tick>
          ) : (
            <p key={key(p.kind, p.targetId)} className="text-sm">{p.name} <span className="text-muted-foreground">({KIND_HEADINGS[p.kind]}) stays there.</span></p>
          ))}
        </SettingsSection>
      )}

      <div className="flex flex-col gap-3">
        {newParts.length > 0 && owners.length > 1 && (
          <Field className="w-full sm:w-80">
            <FieldLabel htmlFor="promotion-owner">Owner of the new parts</FieldLabel>
            <NativeSelect id="promotion-owner" value={ownerId} onChange={(e) => setOwnerId(e.target.value)}>
              {owners.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
            </NativeSelect>
          </Field>
        )}
        {refused.length > 0 && <p className="text-sm text-destructive">Untick what cannot be promoted: {refused.map((k) => parts.get(k)!.name).join(", ")}.</p>}
        {unaccepted.length > 0 && <p className="text-sm">Confirm the changes that can break numbers: {unaccepted.map((k) => parts.get(k)!.name).join(", ")}.</p>}
        <Button className="self-start max-md:min-h-11" disabled={pending || nothing || refused.length > 0 || unaccepted.length > 0} onClick={apply}>
          {pending ? "Working…" : `Apply to ${to.name}`}
        </Button>
      </div>
    </div>
  );
}
