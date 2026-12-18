"use client";
// Workspace settings > Ask Ziffr (spec 0119, ticket 10; GLOSSARY: Ask Ziffr, Model Key). An Owner or Admin adds, replaces or removes the
// Workspace's own Model Key, ticks the privacy notice first, switches Ask Ziffr off with one tap, sets the two daily caps and reads
// the last 30 days of usage (counts, no question text). The key is typed into a password field, never prefilled, and after saving
// only its last four characters show. The core checks every rule again.
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { shown, unwrap } from "@/lib/action-error";
import { SettingsSection } from "@/components/page-templates";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { removeAskKey, replaceAskKey, saveAskKey, setAskEnabled, setAskLimits } from "@/app/ask-ziffr-actions";

/** What the section needs, all read on the server for an Owner or Admin. */
export type AskZiffrView =
  | { kind: "no-plan" }
  | { kind: "no-key"; providerName: string }
  | { kind: "key"; providerName: string; lastFour: string; setAt: string; enabled: boolean; capPerson: number; capWorkspace: number; usage: { day: string; person: string | null; questions: number; tokens: number }[] };

const INTRO = "Ask Ziffr answers questions in your chat app. \"How are we doing\" is free and needs no key. For other open questions, add your own key from your model provider: it answers them there, only with what the person asking may see.";

/** The notice a person ticks before a key can be saved; the words are fixed by the spec. */
export const privacyNotice = (provider: string) => `Your questions, and the numbers and words needed to answer them, are sent to ${provider} under your own account. Ziffr does not see your provider's answer except to show it to the person who asked. Check your provider's terms for how long they keep it.`;

const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

/** The key form: used to add a key and to replace one. Not prefilled; Save stays off until the notice is ticked and a key is typed. */
function KeyForm({ providerName, replacing, onDone }: { providerName: string; replacing: boolean; onDone: () => void }) {
  const [pending, start] = useTransition();
  const [key, setKey] = useState("");
  const [ticked, setTicked] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const save = () => start(async () => {
    setProblem(null);
    try {
      unwrap(await (replacing ? replaceAskKey : saveAskKey)({ provider: "anthropic", key, privacyAcknowledged: ticked }));
      setKey(""); toast.success(replacing ? "Key replaced" : "Key saved"); onDone();
    } catch (err) { setProblem(shown(err)); }
  });
  return (
    <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); save(); }}>
      <label className="flex flex-col gap-1.5 text-sm font-medium">
        {providerName} key
        <Input type="password" name="model-key" autoComplete="off" autoCapitalize="none" spellCheck={false} value={key} disabled={pending} onChange={(e) => setKey(e.target.value)} className="min-h-11 text-base" />
      </label>
      <label className="flex items-start gap-2 text-sm">
        <Checkbox checked={ticked} disabled={pending} onCheckedChange={(v) => setTicked(v === true)} className="mt-1" />
        <span className="min-w-0">{privacyNotice(providerName)}</span>
      </label>
      {problem && <p role="alert" className="text-sm text-destructive">{problem}</p>}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" className="min-h-11" disabled={pending || !ticked || key.trim().length === 0}>{replacing ? "Replace key" : "Save key"}</Button>
        {replacing && <Button type="button" variant="outline" className="min-h-11" disabled={pending} onClick={onDone}>Cancel</Button>}
      </div>
    </form>
  );
}

/** The two daily caps. */
function Caps({ person, workspace }: { person: number; workspace: number }) {
  const [pending, start] = useTransition();
  const [p, setP] = useState(String(person));
  const [w, setW] = useState(String(workspace));
  const save = () => start(async () => {
    try { unwrap(await setAskLimits(Number(p), Number(w))); toast.success("Saved"); } catch (err) { toast.error("Not saved", { description: shown(err) }); }
  });
  const same = Number(p) === person && Number(w) === workspace;
  return (
    <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); save(); }}>
      <h3 className="text-sm font-semibold">Daily limits</h3>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1.5 text-sm">Questions per person a day
          <Input type="number" inputMode="numeric" min={1} max={1000} step={1} value={p} disabled={pending} onChange={(e) => setP(e.target.value)} className="min-h-11 text-base" /></label>
        <label className="flex flex-col gap-1.5 text-sm">Questions for the Workspace a day
          <Input type="number" inputMode="numeric" min={1} max={10000} step={1} value={w} disabled={pending} onChange={(e) => setW(e.target.value)} className="min-h-11 text-base" /></label>
      </div>
      <div><Button type="submit" variant="outline" className="min-h-11" disabled={pending || same}>Save limits</Button></div>
    </form>
  );
}

/** The last 30 days, by person and day: questions and tokens, never a question's text. */
function Usage({ rows }: { rows: { day: string; person: string | null; questions: number; tokens: number }[] }) {
  return (
    <div className="flex flex-col gap-2">
      <h3 className="text-sm font-semibold">Last 30 days</h3>
      {rows.length === 0 ? <p className="text-sm text-muted-foreground">No questions yet.</p> : (
        <ul className="flex flex-col divide-y text-sm">
          {rows.map((r, i) => (
            <li key={`${r.day}-${r.person ?? "erased"}-${i}`} className="flex min-w-0 flex-wrap justify-between gap-x-3 gap-y-0.5 py-1.5">
              <span className="min-w-0 break-words">{day(r.day)} · {r.person ?? "A person who left"}</span>
              <span className="text-muted-foreground">{r.questions} {r.questions === 1 ? "question" : "questions"} · {r.tokens.toLocaleString("en-GB")} tokens</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** The key that is set: last four, when, Replace, Remove with a confirm, the switch, the caps and the usage. */
function KeySet({ v }: { v: Extract<AskZiffrView, { kind: "key" }> }) {
  const [pending, start] = useTransition();
  const [replacing, setReplacing] = useState(false);
  const [removing, setRemoving] = useState(false);
  const act = (work: () => Promise<unknown>, done: string) => start(async () => {
    try { unwrap(await work()); toast.success(done); } catch (err) { toast.error("Not done", { description: shown(err) }); }
    setRemoving(false);
  });
  return (
    <>
      <div className="flex flex-col gap-1 text-sm">
        <p>{v.providerName} key ending …{v.lastFour}, set on {day(v.setAt)}.</p>
        <p className="text-muted-foreground">Ask Ziffr is {v.enabled ? "on" : "off"}. {v.enabled ? "" : "Open questions get the free reply until you switch it on."}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant={v.enabled ? "outline" : "default"} className="min-h-11" disabled={pending} aria-pressed={v.enabled} onClick={() => act(() => setAskEnabled(!v.enabled), v.enabled ? "Ask Ziffr is off" : "Ask Ziffr is on")}>{v.enabled ? "Switch off" : "Switch on"}</Button>
        <Button type="button" variant="outline" className="min-h-11" disabled={pending || replacing} onClick={() => setReplacing(true)}>Replace key</Button>
        {!removing && <Button type="button" variant="outline" className="min-h-11" disabled={pending} onClick={() => setRemoving(true)}>Remove key</Button>}
      </div>
      {removing && (
        <div role="alertdialog" aria-label="Remove the key" className="flex flex-col gap-2 rounded-md border p-3 text-sm">
          <p>Remove the key? It is deleted from Ziffr, and open questions get the free reply until you add a key again.</p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="destructive" className="min-h-11" disabled={pending} onClick={() => act(() => removeAskKey(), "Key removed")}>Yes, remove it</Button>
            <Button type="button" variant="outline" className="min-h-11" disabled={pending} onClick={() => setRemoving(false)}>Keep it</Button>
          </div>
        </div>
      )}
      {replacing && <KeyForm providerName={v.providerName} replacing onDone={() => setReplacing(false)} />}
      <Caps person={v.capPerson} workspace={v.capWorkspace} />
      <Usage rows={v.usage} />
    </>
  );
}

/** The "Ask Ziffr" section for an Owner or Admin. */
export function AskZiffrSection({ view }: { view: AskZiffrView }) {
  return (
    <SettingsSection title="Ask Ziffr" description={INTRO}>
      {view.kind === "no-plan" && <p className="text-sm">Your plan does not include answering with your own key. It is part of Team, Business and the free trial. The free reply to &quot;how are we doing&quot; works on every plan.</p>}
      {view.kind === "no-key" && <KeyForm providerName={view.providerName} replacing={false} onDone={() => undefined} />}
      {view.kind === "key" && <KeySet v={view} />}
    </SettingsSection>
  );
}
