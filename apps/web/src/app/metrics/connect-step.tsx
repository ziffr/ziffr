"use client";
// Connecting one Metric to its numbers (spec 0150; GLOSSARY: Metric, Feed, Feed Key, Spreadsheet Source): the last step
// of New metric and "Connect it". It reuses the spreadsheet reader, the Google Sheet set-up and the Feed forms; what is
// offered follows what the core said this person may do, and the core checks every action again.
import Link from "next/link";
import { useCallback, useEffect, useState, useTransition } from "react";
import { Download } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { CopyButton } from "@/components/copy-button";
import { SheetStillOpen } from "@/components/template-sheet-fields";
import { TemplateNextSteps, type StepsFor } from "@/components/template-next-steps";
import { ConnectSheet } from "@/app/connect-google-sheet/connect";
import { addFeedToMetric, createFeedKey } from "@/app/feed-actions";
import { downloadFeedTemplate } from "@/app/feed-template-actions";
import { NewFeedForm } from "@/app/settings/feeds/new-feed-form";
import { SendValues, type SendSetup } from "@/app/settings/feeds/send-values";
import { SpreadsheetScreen } from "@/app/sources/spreadsheet/spreadsheet-screen";
import { shown, unwrap } from "@/lib/action-error";
import { save } from "@/lib/save-file";
import type { TemplateSteps } from "@ziffr/core/template-steps";
import { connectData, type ConnectData } from "./connect-actions";

const BOX = "stock min-w-0 space-y-3 rounded-[var(--radius-card)] p-5";
const TAP = "max-sm:min-h-11";

/** Which way the person said the numbers come. */
export type ConnectWay = "spreadsheet" | "system";

/** The connection, and "Later" and "Open the metric" under it. `newName` and `template` are what step 2 of the wizard named. */
export function ConnectStep({ initial, way, newName, template, next }: { initial: ConnectData; way: ConnectWay; newName?: string; template?: string; next?: string }) {
  const [data, setData] = useState(initial);
  const { id, slug, arrived } = data.connection;
  const reload = useCallback(async () => {
    const next = await connectData(id);
    if (next) setData(next);
    return next;
  }, [id]);
  return (
    <div className="min-w-0 space-y-4">
      {way === "spreadsheet" ? <Spreadsheet data={data} reload={reload} /> : <System data={data} reload={reload} newName={newName} template={template} />}
      <div className="flex flex-wrap items-center gap-2">
        {/* Inside First Steps one press goes on, whether or not a number has arrived; a full load reads the new Metric. */}
        {next ? <Button type="button" variant={arrived ? "default" : "outline"} className={TAP} onClick={() => window.location.assign(next)}>{arrived ? "Go on" : "Later"}</Button> : <>
        <Link href={`/metrics/${slug}`} className={buttonVariants({ variant: arrived ? "default" : "outline", className: TAP })}>Open the metric</Link>
        {!arrived && <Link href="/metrics" className={buttonVariants({ variant: "ghost", className: TAP })}>Later</Link>}
        </>}
      </div>
    </div>
  );
}

function Spreadsheet({ data, reload }: { data: ConnectData; reload: () => Promise<unknown> }) {
  const { connection, sheet } = data;
  const [kind, setKind] = useState<"file" | "google">("file");
  return (
    <div className="min-w-0 space-y-4">
      {sheet && (
        <RadioGroup aria-label="Which spreadsheet" value={kind} onValueChange={(v) => setKind(v as "file" | "google")} className="gap-3">
          {([["file", "A file", "Excel, CSV or OpenDocument. Choose the new file each time."], ["google", "A live Google Sheet", "The numbers arrive every day by themselves. It runs in n8n."]] as const).map(([value, label, hint]) => (
            <label key={value} className="flex min-h-11 items-center gap-3">
              <RadioGroupItem value={value} />
              <span><span className="font-medium">{label}</span> <span className="block text-sm text-muted-foreground">{hint}</span></span>
            </label>
          ))}
        </RadioGroup>
      )}
      {sheet && kind === "google" ? (
        <ConnectSheet tool="google" workspaceId={data.workspaceId} state={sheet} automationUrl={data.automationUrl} onRefresh={reload} />
      ) : connection.file ? (
        <>
          {/* The reading context stays with the screen; a reload of this step must not remount it. */}
          <SpreadsheetScreen metrics={[connection.file]} sources={[]} numberStyle={data.numberStyle} slug={connection.slug} />
          <p className="text-sm text-muted-foreground">After you send it, “See this spreadsheet” also offers to let the file come by itself.</p>
        </>
      ) : <p className={BOX}>Only a Submitter of this Metric can send its values from a file. Add yourself as a Submitter on its page first.</p>}
    </div>
  );
}

/** Whether the first number is there: asked again every 15 seconds, and on "Check". */
function Waiting({ data, reload }: { data: ConnectData; reload: () => Promise<ConnectData | null> }) {
  const { arrived } = data.connection;
  const [busy, start] = useTransition();
  const [looked, setLooked] = useState(false);
  useEffect(() => {
    if (arrived) return;
    const every = setInterval(() => void reload(), 15_000);
    return () => clearInterval(every);
  }, [arrived, reload]);
  return (
    <div className={BOX} role="status" data-testid="connect-waiting">
      {arrived ? <p className="font-medium">✓ The first number has arrived.</p> : (
        <>
          <p className="font-medium">Waiting for the first number …</p>
          {looked && !busy && <p className="text-sm text-muted-foreground">Nothing yet. Run it once where it runs, then check again.</p>}
          <Button type="button" variant="outline" className={TAP} disabled={busy} onClick={() => start(async () => { await reload(); setLooked(true); })}>{busy ? "Checking…" : "Check"}</Button>
        </>
      )}
    </div>
  );
}

function System({ data, reload, newName, template }: { data: ConnectData; reload: () => Promise<ConnectData | null>; newName?: string; template?: string }) {
  const { connection, send } = data;
  const [busy, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  // Decided when the step opens, then kept: the form shows the new key once and must not be replaced by a reload.
  const [making, setMaking] = useState(() => connection.mayMakeFeeds && (Boolean(newName) || connection.feeds.length === 0));
  const [name, setName] = useState(newName ?? "");
  const [made, setMade] = useState(false);
  const others = connection.choices.filter((c) => !connection.feeds.some((f) => f.id === c.id));
  const add = (feedId: string) => start(async () => {
    setError(null);
    try {
      unwrap(await addFeedToMetric(connection.id, feedId));
      setMaking(false);
      await reload();
    } catch (e) { setError(shown(e)); }
  });

  // Nothing to set up and nobody to ask: Practice and Showcase Workspaces take no Feeds.
  if (connection.noFeeds) return <p className={BOX}>This Workspace is for trying Ziffr, so no system can send numbers to it. The Metric is saved.</p>;
  if (making && send) {
    return (
      <div className="min-w-0 space-y-4">
        {!made && others.length > 0 && <ChooseFeed label="Or use a Feed you have" feeds={others} busy={busy} onChoose={add} />}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <NewFeedForm metrics={[{ id: connection.id, name: connection.name }]} initial={{ name, metricId: connection.id, template }} workspaceZone={data.zone} send={send} feeds={connection.choices}
          onMade={() => { setMade(true); void reload(); }} onClose={() => { setName(""); setMade(false); setMaking(false); void reload(); }} canCancel={connection.feeds.length > 0} />
        {made && <Waiting data={data} reload={reload} />}
      </div>
    );
  }
  if (connection.feeds.length === 0) {
    return (
      <div className="min-w-0 space-y-4">
        {connection.maySetFeeds && others.length > 0 ? <ChooseFeed label="Choose a Feed" feeds={others} busy={busy} onChoose={add} /> : <p className={BOX}>Ask an Owner or Admin to set up a Feed for “{connection.name}”. The Metric is saved and waits for it.</p>}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      </div>
    );
  }
  return (
    <div className="min-w-0 space-y-4">
      {send ? connection.feeds.map((f) => <ExistingFeed key={f.id} feed={f} data={data} send={send} template={template} />)
        : <p className={BOX}>{connection.feeds.map((f) => f.name).join(", ")} sends this Metric’s numbers once it is run with its Feed Key. An Owner or Admin has the key and the files for it.</p>}
      {connection.mayMakeFeeds && <Button type="button" variant="ghost" className={TAP} onClick={() => setMaking(true)}>Use a new Feed instead</Button>}
      <Waiting data={data} reload={reload} />
    </div>
  );
}

function ChooseFeed({ label, feeds, busy, onChoose }: { label: string; feeds: { id: string; name: string }[]; busy: boolean; onChoose: (id: string) => void }) {
  const [picked, setPicked] = useState("");
  return (
    <div className={BOX}>
      <Field>
        <FieldLabel htmlFor="connect-feed">{label}</FieldLabel>
        <NativeSelect id="connect-feed" className="w-full" value={picked} onChange={(e) => setPicked(e.target.value)}>
          <option value="">Pick a Feed…</option>
          {feeds.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
        </NativeSelect>
      </Field>
      <Button type="button" className={TAP} disabled={busy || !picked} onClick={() => onChoose(picked)}>Use this Feed</Button>
    </div>
  );
}

/** A Feed that already submits to the Metric (Owners and Admins): a new key shown once, the template's file and the code. */
function ExistingFeed({ feed, data, send, template }: { feed: { id: string; name: string }; data: ConnectData; send: SendSetup; template?: string }) {
  const { connection } = data;
  const [busy, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [secret, setSecret] = useState<string | null>(null);
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const [file, setFile] = useState<{ name: string; missing: string[]; next: TemplateSteps; mail: StepsFor } | null>(null);
  const chosen = send.templates.find((t) => t.id === template);
  const makeKey = () => start(async () => {
    setError(null);
    try {
      const expiresOn = new Date(Date.now() + 90 * 86400000).toISOString().slice(0, 10);
      setSecret(unwrap(await createFeedKey(feed.id, { name: "Main key", expiresOn })) as string);
    } catch (e) { setError(shown(e)); }
  });
  const download = (id: string) => start(async () => {
    setError(null);
    try {
      const r = unwrap(await downloadFeedTemplate({ template: id, tool: "n8n", metrics: [connection.id], feedId: feed.id, newFeedName: "", makeKey: false })) as { fileName: string; workflow: string; next: TemplateSteps; whereMissing?: string[] };
      save(r.fileName, r.workflow, "application/json");
      setFile({ name: r.fileName, missing: r.whereMissing ?? [], next: r.next, mail: { tool: "n8n", template: id, metrics: [connection.id], feedId: feed.id } });
    } catch (e) { setError(shown(e)); }
  });
  return (
    <section className={BOX} aria-label={`Feed ${feed.name}`}>
      <h3 className="font-medium [overflow-wrap:anywhere]">Feed “{feed.name}”</h3>
      {secret ? (
        <Field>
          <FieldLabel htmlFor={`connect-key-${feed.id}`}>Your Feed Key. It is shown only once: copy it now and keep it secret.</FieldLabel>
          <div className="flex flex-wrap items-center gap-2">
            <Input id={`connect-key-${feed.id}`} readOnly value={secret} onFocus={(e) => e.target.select()} className="min-w-0 flex-1 font-mono max-sm:text-base" />
            <CopyButton text={secret} what="the Feed Key" className="max-md:h-11" />
          </div>
        </Field>
      ) : <Button type="button" variant="outline" className={TAP} disabled={busy} onClick={makeKey}>Make a new key</Button>}
      {chosen && <Button type="button" variant="outline" className={`${TAP} h-auto whitespace-normal`} disabled={busy} onClick={() => download(chosen.id)}><Download aria-hidden /> Download {chosen.label}</Button>}
      {file && (
        <div className="space-y-2 text-sm">
          <p role="status" className="text-muted-foreground">Downloaded <code className="break-all">{file.name}</code>. Import it in your tool, then follow these steps.</p>
          <SheetStillOpen missing={file.missing} />
          <TemplateNextSteps next={file.next} mail={file.mail} />
        </div>
      )}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <SendValues setup={send} feeds={[{ ...feed, metricCount: 1 }]} feedId={feed.id} metricIds={[connection.id]} keyName={secret ? "Main key" : undefined} templatesOpen={templatesOpen} onTemplatesOpenChange={setTemplatesOpen} />
    </section>
  );
}
