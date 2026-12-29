"use client";
// The Feed and the n8n workflow of a Pack Draft, on "What's in it" (spec 0142; GLOSSARY: Pack Draft, Feed): a Feed is
// taken with the Automation Template its numbers come with, and the file n8n exports is uploaded, cleaned on the server,
// listed with what was removed, and the values its author wrote into it are replaced or confirmed before publishing.
import { useId, useState, useTransition } from "react";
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

/** The workflows kept with the draft, the upload, and the author's own values. */
function DraftFlows({ draftId, kept }: { draftId: string; kept: PackDraftFlows }) {
  const base = useId();
  const [removed, setRemoved] = useState<{ file: string; removed: string[] }[]>([]);
  const [values, setValues] = useState<Record<string, string>>({});
  const { pending, run, problem, setProblem } = useChange();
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
        <p className="text-muted-foreground">Ziffr removes keys, ids, credentials and data of your n8n before it keeps the file, and tells you what it removed. A version with workflows needs Ziffr 0.59 or later.</p>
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
      {kept.values.length > 0 && (
        <div className="space-y-3 rounded-md border border-border p-3">
          <h3 className="font-medium">Values you wrote into the workflow</h3>
          <p>These are published as they stand. Replace any that are yours, such as a test number, then confirm.</p>
          {kept.values.map((v, i) => (
            <div key={v.id} className="space-y-1">
              <label htmlFor={`${base}-v${i}`} className="block">{v.node}: {v.field} <span className="text-muted-foreground">({v.file})</span></label>
              <Textarea id={`${base}-v${i}`} className="min-h-11 text-base break-all md:text-sm" rows={Math.min(8, Math.max(1, v.value.split("\n").length, Math.ceil(v.value.length / 40)))} value={values[v.id] ?? v.value} onChange={(e) => setValues((s) => ({ ...s, [v.id]: e.target.value }))} />
            </div>
          ))}
          <Button type="button" className={LONG_BUTTON} disabled={pending} onClick={() => run(async () => { unwrap(await confirmDraftValues(draftId, values, kept.fingerprint)); setValues({}); })}>Confirm these values</Button>
          <p role="status">{kept.confirmed ? "Confirmed." : "Not confirmed yet: the Starter Kit cannot be published until you do."}</p>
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
