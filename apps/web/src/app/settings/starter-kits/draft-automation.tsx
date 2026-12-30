"use client";
// The Feed and the n8n workflow of a Pack Draft, on "What's in it" (spec 0142; GLOSSARY: Pack Draft, Feed): a Feed is
// taken with the Automation Template its numbers come with, and the file n8n exports is uploaded, cleaned on the server,
// listed with what was removed, and the values its author wrote into it are replaced or confirmed before publishing.
import { useEffect, useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { FEED_TEMPLATE_LABELS } from "@ziffr/pack/comes-from";
import type { PackDraftFeed } from "@ziffr/core/pack-draft-feed";
import type { PackDraftFlows } from "@ziffr/core/pack-draft-flows";
import { FlowList } from "@/app/kit-offers/flow-list";
import { Textarea } from "@/components/ui/textarea";
import { addDraftFeed, addDraftFlows, confirmDraftValues, removeDraftFlow } from "@/app/pack-draft-actions";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/native-select";
import { shown, unwrap } from "@/lib/action-error";
import { LONG_BUTTON } from "./draft-steps";

const PLAIN_FIELDS: Record<string, string> = {
  url: "Web address", jsCode: "Code", jsonBody: "What is sent", jsonOutput: "What the step hands on",
  "assignments › name": "Name of a column this step sets", "assignments › value": "What a column is set to",
  "queryParameters › name": "Name of a part of the web address", "headerParameters › name": "Name of a header", "bodyParameters › name": "Name of a part of what is sent",
  "conditions › leftValue": "What is compared", "conditions › rightValue": "What it is compared with",
};
/** A field's place in the workflow, in plain words. A column's own name, as the author typed it, stays as it is. */
function plainField(field: string): string {
  if (Object.hasOwn(PLAIN_FIELDS, field)) return PLAIN_FIELDS[field];
  if (!field.includes(" › ")) return field;
  const words = field.split(" › ").map((part) => part.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase()).join(", ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** The most all chosen files may weigh before they are read; the server holds the real limits. */
const FLOW_BYTES = 2 * 1024 * 1024;

/** Runs one change, says what went wrong under its own section, and reads the page again. */
function useChange() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [problem, setProblem] = useState<string | null>(null);
  const run = (change: () => Promise<void>) => start(async () => {
    setProblem(null);
    try {
      await change();
      router.refresh();
    } catch (e) {
      setProblem(shown(e));
    }
  });
  return { pending, run, problem, setProblem };
}

const Problem = ({ children }: { children: string | null }) => (children ? <p role="alert" className="font-medium text-destructive">{children}</p> : null);

/** Takes one of the Workspace's Feeds into the draft; drawn only when there is one to take. */
function DraftFeed({ draftId, feeds }: { draftId: string; feeds: PackDraftFeed[] }) {
  const base = useId();
  const [feedId, setFeedId] = useState("");
  const [template, setTemplate] = useState("");
  const [added, setAdded] = useState<string[] | null>(null);
  const { pending, run, problem } = useChange();
  const feed = feeds.find((f) => f.id === feedId);
  return (
    <section aria-labelledby={`${base}-h`} className="layout-reading space-y-3 text-sm [overflow-wrap:anywhere]">
      <h2 id={`${base}-h`} className="font-medium">Feed (optional)</h2>
      <p>Whoever installs gets the numbers this Feed sends, and is told which Automation Template delivers them. The Feed itself and its Feed Key stay here.</p>
      <div className="space-y-1">
        <label htmlFor={`${base}-feed`} className="block">Feed</label>
        <NativeSelect id={`${base}-feed`} className="w-full" value={feedId} onChange={(e) => { setFeedId(e.target.value); setAdded(null); setTemplate(feeds.find((f) => f.id === e.target.value)?.template ?? ""); }}>
          <option value="">Choose a Feed</option>
          {feeds.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
        </NativeSelect>
      </div>
      {feed && (
        <>
          <p className="text-muted-foreground">Sends: {feed.metrics.map((m) => m.name).join(", ")}</p>
          <div className="space-y-1">
            <label htmlFor={`${base}-template`} className="block">Automation Template</label>
            <NativeSelect id={`${base}-template`} className="w-full" value={template} onChange={(e) => setTemplate(e.target.value)}>
              <option value="">Choose a template</option>
              {Object.entries(FEED_TEMPLATE_LABELS).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
            </NativeSelect>
          </div>
          <Button type="button" className={LONG_BUTTON} disabled={pending || !template} onClick={() => run(async () => setAdded(unwrap(await addDraftFeed(draftId, feedId, template)).metrics))}>Add the Feed</Button>
        </>
      )}
      <Problem>{problem}</Problem>
      <p role="status">{added && `Added: ${added.join(", ")}. “Where the numbers come from” in step 2 now offers its template.`}</p>
    </section>
  );
}

/** The listed values, one group for each step of each file, in the order they stand. */
function byStep(values: PackDraftFlows["values"]) {
  const groups = new Map<string, PackDraftFlows["values"]>();
  for (const v of values) {
    const step = JSON.stringify([v.file, v.node]);
    groups.set(step, [...(groups.get(step) ?? []), v]);
  }
  return [...groups];
}

const NOT_KEPT = "You have changes that are not kept yet";

/** While there are such changes: asks before the page is left, and does not let the publish step open. */
function useHoldWhile(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return;
    const before = (e: BeforeUnloadEvent) => e.preventDefault();
    const click = (e: MouseEvent) => {
      const link = (e.target as Element).closest?.("a[href]");
      const href = link?.getAttribute("href");
      if (!href || href.startsWith("#") || link?.getAttribute("target") === "_blank") return;
      const stay = /\/publish(?:\/|$)/.test(href)
        ? (window.alert(`${NOT_KEPT}. Choose “Confirm and keep” before you publish.`), true)
        : !window.confirm(`${NOT_KEPT}. Leave without keeping them?`);
      if (stay) { e.preventDefault(); e.stopPropagation(); }
    };
    window.addEventListener("beforeunload", before);
    document.addEventListener("click", click, true);
    return () => { window.removeEventListener("beforeunload", before); document.removeEventListener("click", click, true); };
  }, [dirty]);
}

/** The workflows kept with the draft, the upload, and the author's own values. */
function DraftFlows({ draftId, kept }: { draftId: string; kept: PackDraftFlows }) {
  const base = useId();
  const [removed, setRemoved] = useState<{ file: string; removed: string[] }[]>([]);
  const [values, setValues] = useState<Record<string, string>>({});
  const { pending, run, problem, setProblem } = useChange();
  const changed = Object.fromEntries(kept.values.flatMap((v) => (values[v.id] !== undefined && values[v.id] !== v.value ? [[v.id, values[v.id]]] : [])));
  const dirty = Object.keys(changed).length > 0;
  useHoldWhile(dirty);
  const upload = (files: File[]) => {
    setRemoved([]);
    if (!files.length) return;
    if (files.length > 30 || files.reduce((n, f) => n + f.size, 0) > FLOW_BYTES) return setProblem("Choose at most 30 files with 2 MB together.");
    run(async () => {
      const texts = Object.fromEntries(await Promise.all(files.map(async (f) => [f.name, await f.text()] as const)));
      setRemoved(unwrap(await addDraftFlows(draftId, texts)));
      setValues({});
    });
  };
  return (
    <section id="automation" aria-labelledby={`${base}-h`} className="layout-reading space-y-3 text-sm [overflow-wrap:anywhere]">
      <h2 id={`${base}-h`} className="font-medium">n8n workflow (optional)</h2>
      <div className="space-y-1">
        <label htmlFor={`${base}-file`} className="block">Upload the file n8n exports</label>
        <input id={`${base}-file`} type="file" multiple accept="application/json,.json" disabled={pending} onChange={(e) => { upload([...(e.target.files ?? [])]); e.target.value = ""; }} className="block w-full min-w-0 text-base file:mr-3 file:min-h-11 file:rounded-md file:border file:border-input file:bg-background file:px-3 file:font-medium file:text-foreground md:text-sm" />
        <p className="text-muted-foreground">Ziffr removes credentials, ids, data of your n8n and the keys it recognises before it keeps the file, and tells you what it removed. It cannot recognise every secret, so read the list below before you publish. A version with workflows needs Ziffr 0.59 or later.</p>
      </div>
      <Problem>{problem}</Problem>
      <div role="status" className="space-y-2">
        {pending && <p>One moment</p>}
        {removed.map((f) => (
          <div key={f.file}>
            <p className="font-medium">{f.file}: {f.removed.length ? "removed before keeping it" : "nothing had to be removed"}</p>
            {f.removed.length > 0 && <ul className="list-disc pl-4">{f.removed.map((r) => <li key={r}>{r}</li>)}</ul>}
          </div>
        ))}
      </div>
      {kept.flows.length > 0 && (
        <FlowList flows={kept.flows} extra={(f) => (
          <Button type="button" variant="outline" className="h-11" disabled={pending} aria-label={`Remove ${f.file}`} onClick={() => run(async () => { unwrap(await removeDraftFlow(draftId, f.file)); setRemoved([]); })}>Remove</Button>
        )} />
      )}
      {kept.flows.length > 0 && (
        <div className="space-y-3 rounded-md border border-border p-3">
          <h3 className="font-medium">What is written into the workflow</h3>
          <p>All of this is published as it stands. Read it, change or empty what is yours, then confirm. Names of steps and columns are changed in n8n: rename there and upload again.</p>
          {byStep(kept.values).map(([step, list]) => (
            <fieldset key={step} className="min-w-0 space-y-2 border-t border-border pt-2">
              <legend className="float-left w-full font-medium">{list[0].node || "The workflow"} <span className="font-normal text-muted-foreground">({list[0].file})</span></legend>
              {list.map((v) => v.fixed ? (
                v.field !== "name of the step" && <p key={v.id} className="clear-both whitespace-pre-wrap break-all"><span className="text-muted-foreground">{plainField(v.field)}:</span> {v.value}</p>
              ) : (
                <label key={v.id} className="clear-both block space-y-1">
                  <span className="block">{plainField(v.field)}</span>
                  {v.field === "name of the workflow" && v.value.includes(" · ") && <span className="block text-muted-foreground">Ziffr puts Metric and Workspace names after “ · ” in the name of a download. Check that this name holds none before you confirm.</span>}
                  <Textarea className="min-h-11 text-base break-all md:text-sm" rows={Math.min(12, Math.max(1, v.value.split("\n").length, Math.ceil(v.value.length / 30)))} value={values[v.id] ?? v.value} onChange={(e) => setValues((s) => ({ ...s, [v.id]: e.target.value }))} />
                </label>
              ))}
            </fieldset>
          ))}
          <Button type="button" className={LONG_BUTTON} disabled={pending} onClick={() => run(async () => { unwrap(await confirmDraftValues(draftId, changed, kept.fingerprint)); setValues({}); })}>Confirm and keep</Button>
          <p role="status">{dirty ? `${NOT_KEPT}. Choose “Confirm and keep” before you publish.` : kept.confirmed ? "Confirmed." : "Not confirmed yet: the Starter Kit cannot be published until you do."}</p>
        </div>
      )}
    </section>
  );
}

/** Both sections; the Feed one only for who has a Feed to take. */
export function DraftAutomation({ draftId, feeds, flows }: { draftId: string; feeds: PackDraftFeed[]; flows: PackDraftFlows }) {
  return (
    <>
      {feeds.length > 0 && <DraftFeed draftId={draftId} feeds={feeds} />}
      <DraftFlows draftId={draftId} kept={flows} />
    </>
  );
}
