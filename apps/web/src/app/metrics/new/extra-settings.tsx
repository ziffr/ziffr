"use client";
// The rest of what a Metric's page offers, set while the Metric is made (GLOSSARY: Metric, Allowed range, Tag, Workflow,
// Stand-in, Feed figure, Retention, Target Series, Projection, Share, Offer, Metric Owner, Pinned Metric, Alert, Source,
// Calculation Note, Other Names, Attainment). All of
// it is posted as one JSON field, "settings"; the core checks every value and creates all of it or nothing
// (core new-metric-settings.ts). The lists passed in hold only names and ids the person may already see.
import { useEffect, useId, useRef, useState } from "react";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { NativeSelect } from "@/components/ui/native-select";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { draftOf, RetentionFields, settingOf, type Draft } from "@/components/retention-form";
import { DELIVERY_WORDS } from "@/lib/alert-words";
import { PERIOD_VALUE_LABEL, PERIODS_ADD_UP_LABEL } from "@/lib/period-words";
import { ASK_NOTE, ASK_NOTE_DEFAULT, ASK_NOTE_LABEL, ASK_NOTE_SETTING } from "@ziffr/core/ask-note";
import { ATTAINMENT_METHODS, ATTAINMENT_METHOD_LABEL } from "@ziffr/core/attainment-method";
import { RULE_LABEL } from "@ziffr/core/format";

/** Which form asks: a Rating, a calculated Metric and a Total take fewer settings than a Metric people send values for. */
export type ExtraKind = "metric" | "rating" | "calculated" | "total";

/** What the choices offer: names and ids only. */
export type ExtraChoices = {
  viewer: string;
  members: { id: string; name: string; role: string }[];
  groups: { id: number; name: string }[];
  workflows: { id: number; name: string }[];
  offerTargets: { id: string; name: string }[];
  dashboards: { id: number; name: string }[];
  feeds: { id: string; name: string }[];
  allowedRange: boolean;
  sources: { id: string; label: string; offered: boolean }[];
};

type Role = "" | "viewer" | "editor";
const num = (s: string) => (s.trim() === "" || !Number.isFinite(Number(s)) ? undefined : Number(s));
const some = <T extends object>(o: T) => (Object.values(o).some(Boolean) ? o : undefined);

/** The fields. They sit inside the form; `copiedWorkflow` hides the Workflow choice where a copy already offers its own. */
export function ExtraSettings({ kind, choices, copiedWorkflow = false }: { kind: ExtraKind; choices: ExtraChoices; copiedWorkflow?: boolean }) {
  const id = useId();
  const ref = useRef<HTMLInputElement>(null);
  const [v, setV] = useState({ calculationNote: "", otherNames: "", format: "", unitPosition: "", decimals: "", polarity: "", aggregation: "", attainmentMethod: "", submissionRule: "", askNote: "", hidden: false, targetValue: "", allowedMin: "", allowedMax: "", future: false, tags: "", workflowId: "", targets: "", projections: "", ownerId: "", pin: false, dashboardId: "", alert: "", level: "", delivery: "usual", typed: "" });
  const [off, setOff] = useState<string[]>([]);
  const [people, setPeople] = useState<Record<string, Role>>({});
  const [groups, setGroups] = useState<Record<string, Role>>({});
  const [standIns, setStandIns] = useState<Record<string, string>>({});
  const [figures, setFigures] = useState<Record<string, string>>({});
  const [offers, setOffers] = useState<Record<string, { on: boolean; beyond: boolean; calculations: boolean; anonymous: boolean }>>({});
  const [retention, setRetention] = useState<Draft>(draftOf(null, "month"));
  const [sent, setSent] = useState<{ submitters: string[]; feeds: string[] }>({ submitters: [], feeds: [] });
  const set = (patch: Partial<typeof v>) => setV((was) => ({ ...was, ...patch }));
  const takesValues = kind === "metric" || kind === "rating";

  // Who sends the values is chosen elsewhere in the form, partly by buttons that fire no event.
  useEffect(() => {
    const form = ref.current?.closest("form");
    if (!form || !takesValues) return;
    const read = () => {
      const f = new FormData(form);
      const next = { submitters: f.getAll("submitters").map(String), feeds: f.getAll("feeds").map(String) };
      setSent((was) => (JSON.stringify(was) === JSON.stringify(next) ? was : next));
    };
    read();
    const seen = new MutationObserver(read);
    seen.observe(form, { childList: true, subtree: true, attributes: true, attributeFilter: ["value", "aria-checked"] });
    form.addEventListener("change", read);
    return () => { seen.disconnect(); form.removeEventListener("change", read); };
  }, [takesValues]);

  const keptStandIns = Object.fromEntries(Object.entries(standIns).filter(([s, to]) => to && sent.submitters.includes(s)));
  const keptFigures = Object.fromEntries(Object.entries(figures).filter(([f, text]) => text.trim() && sent.feeds.includes(f)));
  const shared = (o: Record<string, Role>) => Object.entries(o).filter(([, role]) => role);
  const settings = some({
    calculationNote: v.calculationNote.trim() || undefined,
    otherNames: v.otherNames.trim() ? v.otherNames.split("\n").map((n) => n.trim()).filter(Boolean) : undefined,
    format: v.format || undefined, unitPosition: v.unitPosition || undefined, decimals: num(v.decimals), polarity: v.polarity || undefined,
    aggregation: v.aggregation || undefined, attainmentMethod: v.attainmentMethod || undefined,
    submissionRule: v.submissionRule || undefined, askNote: v.askNote || undefined,
    sources: off.length ? choices.sources.map((s) => s.id).filter((s) => !off.includes(s)) : undefined,
    hidden: v.hidden || undefined,
    targetValue: num(v.targetValue), allowedMin: num(v.allowedMin), allowedMax: num(v.allowedMax),
    acceptsFuture: v.future || undefined,
    tags: v.tags.trim() ? v.tags.split(",").map((t) => t.trim()).filter(Boolean) : undefined,
    workflowId: num(v.workflowId),
    standIns: some(keptStandIns), feedFigures: some(keptFigures),
    retention: settingOf(retention) ?? undefined,
    retentionTyped: retention.then === "delete" ? v.typed || undefined : undefined,
    targets: v.targets.trim() || undefined, projections: v.projections.trim() || undefined,
    people: shared(people).length ? shared(people).map(([pid, role]) => ({ id: pid, role })) : undefined,
    groups: shared(groups).length ? shared(groups).map(([gid, role]) => ({ id: Number(gid), role })) : undefined,
    offers: Object.entries(offers).some(([, o]) => o.on) ? Object.entries(offers).filter(([, o]) => o.on).map(([workspaceId, o]) => ({ workspaceId, beyond: o.beyond, calculations: o.calculations, anonymous: o.anonymous })) : undefined,
    ownerId: v.ownerId || undefined,
    pin: v.pin || undefined,
    dashboardId: num(v.dashboardId),
    alert: v.alert ? { condition: v.alert === "missing_after_due" ? { kind: v.alert } : v.alert === "at_or_above" || v.alert === "below" ? { kind: v.alert, value: v.level } : { kind: v.alert, share: v.level }, delivery: v.delivery } : undefined,
  });
  const json = settings ? JSON.stringify(settings) : "";
  // The form's "More options" summary reads this field, and a hidden field fires no event of its own.
  useEffect(() => { ref.current?.dispatchEvent(new Event("input", { bubbles: true })); }, [json]);

  const name = (pid: string) => choices.members.find((m) => m.id === pid)?.name ?? "Someone";
  const others = choices.members.filter((m) => m.id !== choices.viewer);
  const field = (label: string, key: "targetValue" | "allowedMin" | "allowedMax") => (
    <div><Label htmlFor={`${id}-${key}`} className="mb-1.5 block">{label}</Label><Input id={`${id}-${key}`} type="number" step="any" value={v[key]} onChange={(e) => set({ [key]: e.target.value })} /></div>
  );
  const pick = (label: string, key: "format" | "unitPosition" | "polarity" | "aggregation" | "attainmentMethod" | "submissionRule" | "askNote", unset: string, options: readonly (readonly [string, string])[]) => (
    <div><Label htmlFor={`${id}-${key}`} className="mb-1.5 block">{label}</Label>
      <NativeSelect id={`${id}-${key}`} className="w-full" value={v[key]} onChange={(e) => set({ [key]: e.target.value })}>
        {unset && <option value="">{unset}</option>}{options.map(([value, words]) => <option key={value} value={value}>{words}</option>)}
      </NativeSelect>
    </div>
  );
  const lines = (label: string, key: "targets" | "projections") => (
    <div><Label htmlFor={`${id}-${key}`} className="mb-1.5 block">{label}</Label><Textarea id={`${id}-${key}`} rows={2} placeholder={"2027-01 500\n2027-02 550"} value={v[key]} onChange={(e) => set({ [key]: e.target.value })} /><p className="mt-1 text-xs text-muted-foreground">One period and number on each line.</p></div>
  );
  const check = (label: string, on: boolean, change: (on: boolean) => void) => (
    <label className="flex min-h-11 items-center gap-2 text-sm sm:min-h-0"><Checkbox checked={on} onCheckedChange={(c) => change(c === true)} />{label}</label>
  );
  const role = (key: string, label: string, map: Record<string, Role>, change: (m: Record<string, Role>) => void) => (
    <div key={key} className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between sm:gap-2">
      <span className="min-w-0 break-words text-sm">{label}</span>
      <NativeSelect aria-label={`Share with ${label}`} value={map[key] ?? ""} onChange={(e) => change({ ...map, [key]: e.target.value as Role })}>
        <option value="">Not shared</option><option value="viewer">Can view</option><option value="editor">Can edit</option>
      </NativeSelect>
    </div>
  );
  const group = (title: string, children: React.ReactNode) => (
    <details className="sm:col-span-2"><summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium sm:min-h-0">{title}</summary><div className="mt-2 grid gap-4">{children}</div></details>
  );

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <input ref={ref} type="hidden" name="settings" value={json} readOnly />
      {kind === "rating" && (
        <>
          <div className="sm:col-span-2"><Label htmlFor={`${id}-note`} className="mb-1.5 block">Calculation Note</Label><Textarea id={`${id}-note`} rows={2} value={v.calculationNote} onChange={(e) => set({ calculationNote: e.target.value })} placeholder="How is it calculated?" /></div>
          <div className="sm:col-span-2"><Label htmlFor={`${id}-names`} className="mb-1.5 block">Other names</Label><Textarea id={`${id}-names`} rows={2} value={v.otherNames} onChange={(e) => set({ otherNames: e.target.value })} placeholder="One per line" /></div>
          <fieldset className="sm:col-span-2">
            <legend className="mb-1.5 text-sm font-medium">Values arrive by</legend>
            <div className="flex flex-wrap gap-x-4">
              {choices.sources.filter((s) => s.offered).map((s) => <div key={s.id}>{check(s.label, !off.includes(s.id), (on) => setOff(on ? off.filter((x) => x !== s.id) : [...off, s.id]))}</div>)}
            </div>
          </fieldset>
          {pick(PERIOD_VALUE_LABEL, "submissionRule", "", (["overwrite", "reject"] as const).map((r) => [r, RULE_LABEL[r]] as const))}
          {pick(ASK_NOTE_SETTING, "askNote", "", [ASK_NOTE_DEFAULT, ...ASK_NOTE.filter((a) => a !== ASK_NOTE_DEFAULT)].map((a) => [a, ASK_NOTE_LABEL[a]] as const))}
        </>
      )}
      {kind === "calculated" && (
        <>
          {pick("Format", "format", "As its Metrics", [["number", "Number"], ["currency", "Money"], ["percent", "Percent"]])}
          {pick("Unit goes", "unitPosition", "As its Metrics", [["after", "after"], ["before", "before"]])}
          {pick(PERIODS_ADD_UP_LABEL, "aggregation", "As it is calculated", [["sum", "Sum"], ["average", "Average"], ["last", "Last value"], ["none", "Does not combine"]])}
        </>
      )}
      {kind === "total" && (
        <>
          {pick("Which way is good", "polarity", "As the first Metric added up", [["higher", "Higher is better"], ["lower", "Lower is better"], ["target", "On target is best"]])}
          <div><Label htmlFor={`${id}-decimals`} className="mb-1.5 block">Decimals</Label><Input id={`${id}-decimals`} type="number" min={0} max={6} step={1} value={v.decimals} onChange={(e) => set({ decimals: e.target.value })} placeholder="automatic" /></div>
        </>
      )}
      {(kind === "calculated" || kind === "total") && <div className="sm:col-span-2">{pick("Attainment", "attainmentMethod", "As the Workspace", ATTAINMENT_METHODS.map((m) => [m, ATTAINMENT_METHOD_LABEL[m]] as const))}</div>}
      {(kind === "total" || kind === "rating") && <div className="sm:col-span-2">{check("Hide from lists", v.hidden, (hidden) => set({ hidden }))}</div>}
      {kind !== "rating" && <div>{field("Target value (exact)", "targetValue")}<p className="mt-1 text-xs text-muted-foreground">Fill in this or Target from and to, not both.</p></div>}
      {kind === "metric" && choices.allowedRange && (
        <div className="grid grid-cols-2 gap-2 sm:col-span-2">
          {field("Lowest accepted", "allowedMin")}{field("Highest accepted", "allowedMax")}
          <p className="col-span-2 text-xs text-muted-foreground">Catches typing mistakes: a value outside waits for someone&apos;s approval first. It is not the target.</p>
        </div>
      )}
      <div className="sm:col-span-2"><Label htmlFor={`${id}-tags`} className="mb-1.5 block">Tags</Label><Input id={`${id}-tags`} value={v.tags} onChange={(e) => set({ tags: e.target.value })} placeholder="Separate with commas" /></div>
      {takesValues && <div className="sm:col-span-2">{check("Accepts forecasts for future periods", v.future, (future) => set({ future }))}</div>}
      {takesValues && !copiedWorkflow && choices.workflows.length > 0 && (
        <div className="sm:col-span-2">
          <Label htmlFor={`${id}-wf`} className="mb-1.5 block">Workflow</Label>
          <NativeSelect id={`${id}-wf`} className="w-full" value={v.workflowId} onChange={(e) => set({ workflowId: e.target.value })}>
            <option value="">None: values publish as they come</option>
            {choices.workflows.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
          </NativeSelect>
          <p className="mt-1 text-xs text-muted-foreground">The Workflow also decides which values count as unusual.</p>
        </div>
      )}
      {takesValues && sent.submitters.map((s) => (
        <div key={s} className="sm:col-span-2">
          <Label htmlFor={`${id}-si-${s}`} className="mb-1.5 block">Stand-in for {name(s)}</Label>
          <NativeSelect id={`${id}-si-${s}`} className="w-full" value={standIns[s] ?? ""} onChange={(e) => setStandIns({ ...standIns, [s]: e.target.value })}>
            <option value="">Nobody</option>
            {choices.members.filter((m) => m.id !== s && m.role !== "guest").map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          </NativeSelect>
        </div>
      ))}
      {takesValues && sent.feeds.map((f) => (
        <div key={f} className="sm:col-span-2">
          <Label htmlFor={`${id}-fig-${f}`} className="mb-1.5 block">Figure the Feed {choices.feeds.find((x) => x.id === f)?.name} brings</Label>
          <Input id={`${id}-fig-${f}`} value={figures[f] ?? ""} onChange={(e) => setFigures({ ...figures, [f]: e.target.value })} placeholder="Leave empty if it brings one figure" />
        </div>
      ))}
      {group("Targets and planned values by period", <>{lines("Targets by period", "targets")}{lines("Planned values", "projections")}</>)}
      {(others.length > 0 || choices.groups.length > 0) && group("Who can see it", <>
        {others.map((p) => role(p.id, p.name, people, setPeople))}
        {choices.groups.map((g) => role(String(g.id), `${g.name} (Group)`, groups, setGroups))}
      </>)}
      {(kind === "metric" || kind === "calculated" || kind === "total") && choices.offerTargets.length > 0 && group("Offer to other Workspaces", choices.offerTargets.map((w) => {
        const o = offers[w.id] ?? { on: false, beyond: false, calculations: false, anonymous: false };
        const change = (patch: Partial<typeof o>) => setOffers({ ...offers, [w.id]: { ...o, ...patch } });
        return (
          <div key={w.id}>
            {check(`Offer to ${w.name}`, o.on, (on) => change({ on }))}
            {o.on && <div className="ml-6">
              {check("May be shown beyond its members", o.beyond, (beyond) => change({ beyond }))}
              {check("May be used in calculations", o.calculations, (calculations) => change({ calculations }))}
              {check("Count it in anonymous comparisons", o.anonymous, (anonymous) => change({ anonymous }))}
            </div>}
          </div>
        );
      }))}
      {group("How long values are kept", <>
        <RetentionFields draft={retention} set={setRetention} spans={["week", "month", "quarter", "year"]} condensable disabled={false} rating={kind === "rating"} />
        {retention.then === "delete" && <div><Label htmlFor={`${id}-typed`} className="mb-1.5 block">Type the Metric&apos;s name to confirm deleting</Label><Input id={`${id}-typed`} value={v.typed} onChange={(e) => set({ typed: e.target.value })} /></div>}
        <p className="text-xs text-muted-foreground">Left as it is, the Workspace&apos;s default applies.</p>
      </>)}
      {group("For you", <>
        {check("Pin to Home", v.pin, (pin) => set({ pin }))}
        {choices.dashboards.length > 0 && (
          <div><Label htmlFor={`${id}-dash`} className="mb-1.5 block">Add to dashboard</Label>
            <NativeSelect id={`${id}-dash`} className="w-full" value={v.dashboardId} onChange={(e) => set({ dashboardId: e.target.value })}>
              <option value="">None</option>{choices.dashboards.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </NativeSelect>
          </div>
        )}
        {kind !== "rating" && (
          <div className="grid gap-2"><Label htmlFor={`${id}-alert`}>Alert me</Label>
            <NativeSelect id={`${id}-alert`} className="w-full" value={v.alert} onChange={(e) => set({ alert: e.target.value })}>
              <option value="">No Alert</option>
              <option value="at_or_above">At or above a number</option>
              <option value="below">Below a number</option>
              <option value="changed_more">Changed by more than a per cent</option>
              <option value="share_of_target">At a per cent of the target</option>
              <option value="missing_after_due">No value after the due date</option>
            </NativeSelect>
            {v.alert && v.alert !== "missing_after_due" && <Input aria-label="Number for the Alert" inputMode="decimal" value={v.level} onChange={(e) => set({ level: e.target.value })} />}
            {v.alert && <NativeSelect aria-label="Tell me by" className="w-full" value={v.delivery} onChange={(e) => set({ delivery: e.target.value })}>
              {Object.entries(DELIVERY_WORDS).map(([d, words]) => <option key={d} value={d}>{words}</option>)}
            </NativeSelect>}
            {v.alert && <p className="text-xs text-muted-foreground">The Metric Owner and Workspace Owners who see the Metric can see that you have an Alert on it, not its condition.</p>}
          </div>
        )}
      </>)}
      {others.some((m) => m.role !== "guest") && (
        <div className="sm:col-span-2">
          <Label htmlFor={`${id}-owner`} className="mb-1.5 block">Owner</Label>
          <NativeSelect id={`${id}-owner`} className="w-full" value={v.ownerId} onChange={(e) => set({ ownerId: e.target.value })}>
            <option value="">You</option>
            {others.filter((m) => m.role !== "guest").map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          </NativeSelect>
          <p className="mt-1 text-xs text-muted-foreground">Another owner takes it over as soon as it is made; you stay on as Editor.</p>
        </div>
      )}
    </div>
  );
}
