"use client";
// "New metric" in three steps (spec 0150; GLOSSARY: Metric, Rating): Measure, Describe, Get numbers. One form holds all
// three, so Back keeps everything typed and nothing is saved before the button of step 3. The last step decides which of
// the four actions creates the Metric; the core checks everything again.
import { useEffect, useRef, useState, useTransition } from "react";
import { flushSync } from "react-dom";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check } from "lucide-react";
import { createDerivedMetric, createMetric, createMetricToConnect } from "@/app/actions";
import { connectData, type ConnectData } from "../connect-actions";
import { sendFirstNumber } from "@/app/first-steps/dashboard-actions";
import { ConnectStep, type ConnectWay } from "../connect-step";
import { createTotal } from "@/app/total-actions";
import { SpreadsheetScreen, type DraftMetric } from "@/app/sources/spreadsheet/spreadsheet-screen";
import { DRAFT_ID, periodWord, type ScreenMetric } from "@/app/sources/spreadsheet/shared";
import { isActionError, UNEXPECTED } from "@/lib/action-error";
import { otherNamesFromLines } from "@ziffr/core/other-names";
import { POLARITY_LABEL } from "@ziffr/core/format";
import type { CatalogMetric, Period, Polarity, UnitPosition } from "@ziffr/core/types";
import type { NumberStyle } from "@ziffr/core/number-style";
import { PendingButton } from "@/components/pending-button";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { CalculationNoteField } from "../calculation-note-field";
import { NameField } from "../name-field";
import { OtherNamesField } from "../other-names-field";
import { UnitExample, UnitFormat, UnitInput, UnitProvider } from "../unit-fields";
import type { CatalogFit } from "./catalog-browser";
import { GetNumbers, type GetNumbersData, type Source, type Way } from "./get-numbers";
import { NameStart, StartFrom, type OwnMetric, type PackMetric } from "./name-start";
import { PeriodField, PeriodProvider, useFormPeriod } from "./period";
import { createRatingAction } from "./rating/actions";
import { ScaleFields, START_SCALE, type Scale } from "./scale-fields";

/** What the form starts from: a blank, a catalog example or a duplicate. */
type WizardStart = {
  name: string; description: string; calculationNote: string; unit: string; unitPosition: UnitPosition;
  format: "number" | "currency" | "percent"; decimals: number; period: string; polarity: Polarity;
  targetMin: number | null; targetMax: number | null; fromCatalogId: number | null; duplicateOf: number | null;
};

/** What a deep link preselects. */
export type WizardInitial = { rating: boolean; source: Source; way: Way };

/** Everything the page read for the wizard. */
export type WizardProps = {
  start: WizardStart;
  initial: WizardInitial;
  once: string;
  data: GetNumbersData;
  ratingsAvailable: boolean;
  ownerName: string;
  money: { unit: string; unit_position: UnitPosition };
  numberStyle: NumberStyle;
  catalog: CatalogMetric[];
  own: OwnMetric[];
  packs: PackMetric[];
  fit: CatalogFit | null;
  /** Whether "a file with many Metrics" is offered (spec 0115). */
  fromFile: boolean;
  /** The settings of a Metric people or systems send values for, drawn by the page. */
  moreOptions: React.ReactNode;
  /** Set where the wizard is a chapter of First Steps (spec 0151). */
  onboarding?: WizardOnboarding;
};

/** The wizard inside First Steps: where it goes when the Metric is there, and what stands under step 1. */
export type WizardOnboarding = { workspaceId: string; next: string; startFrom?: React.ReactNode };

const STEPS = ["Measure", "Describe", "Get numbers"];
const QUESTIONS = ["What do you want to measure?", "How would you describe what you measure?", "How do you get the value?"];

/** The three steps. */
export function MetricWizard(props: WizardProps) {
  const { start, money, numberStyle } = props;
  return (
    <UnitProvider format={start.format} unit={start.unit} unitPosition={start.unitPosition} decimals={start.decimals} money={money} numberStyle={numberStyle} maxDecimals={4} idPrefix="new">
      <PeriodProvider initial={props.initial.rating ? "week" : start.period}>
        <Steps {...props} />
      </PeriodProvider>
    </UnitProvider>
  );
}

/** Adds what step 1 or 2 asked to the "settings" field, without overriding what was chosen there. */
function withSettings(json: string, more: Record<string, unknown>): string {
  const settings = { ...Object.fromEntries(Object.entries(more).filter(([, v]) => v !== undefined)), ...(json ? JSON.parse(json) : {}) };
  return Object.keys(settings).length ? JSON.stringify(settings) : "";
}

const number = (v: string) => (v.trim() === "" || !Number.isFinite(Number(v)) ? null : Number(v));

/** The Metric that was just saved and waits to be connected. */
type Made = { connect: ConnectData; way: ConnectWay; partly: boolean; newName?: string; template?: string };

function Steps({ start, initial, once, data, ratingsAvailable, ownerName, money, numberStyle, catalog, own, packs, fit, fromFile, moreOptions, onboarding }: WizardProps) {
  const router = useRouter();
  const period = useFormPeriod();
  const [step, setStep] = useState(1);
  const [rating, setRating] = useState(initial.rating);
  const [scale, setScale] = useState<Scale>(START_SCALE);
  const [source, setSource] = useState<Source>(initial.source);
  const [way, setWay] = useState<Way>(initial.way);
  const [formula, setFormula] = useState("");
  const [picked, setPicked] = useState<number[]>([]);
  const [targets, setTargets] = useState("own");
  // Whether saving sends anyone a request, for the button of step 3 (WhoSendsIt reports it).
  const [sends, setSends] = useState(data.submitters.length > 0);
  const [error, setError] = useState<string | null>(null);
  // Set once the Metric is saved and is to be connected: the steps give way, so nothing can be sent or changed again.
  const [made, setMade] = useState<Made | null>(null);
  // "From a spreadsheet": the filled form waits here, and nothing is saved until the file's last button.
  const [file, setFile] = useState<{ metric: ScreenMetric; posted: FormData } | null>(null);
  // Inside First Steps: the Metric is saved, its first number was not accepted.
  const [refused, setRefused] = useState<string | null>(null);
  const [busy, begin] = useTransition();
  const form = useRef<HTMLFormElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);
  const chosen: Source = rating ? "someone" : source;
  // Also with no Feed to choose: the Metric keeps the way and the next screen says whom to ask.
  const system = chosen === "system" && !data.demo;

  // A new step starts at its question, for eyes and screen readers.
  useEffect(() => {
    if (!moved.current) return;
    heading.current?.focus();
  }, [step, made]);
  const go = (to: number) => { moved.current = true; setError(null); setStep(to); };

  /** Shows the first field of steps 1 to `last` that is not filled in as it must be, on its step. */
  const complete = (last: number) => {
    for (let n = 1; n <= last; n++) {
      const bad = [...form.current!.querySelectorAll<HTMLInputElement>(`[data-step="${n}"] :is(input, select, textarea)`)].find((el) => el.willValidate && !el.validity.valid);
      if (!bad) continue;
      flushSync(() => setStep(n));
      for (let d = bad.closest("details"); d; d = d.parentElement?.closest("details") ?? null) d.open = true;
      bad.reportValidity();
      return false;
    }
    return true;
  };

  const create = async (f: FormData) => {
    const text = (k: string) => String(f.get(k) ?? "");
    if (rating) {
      const steps = scale.rows.map((r) => ({ label: r.label, value: number(r.value) }));
      const settings = withSettings(text("settings"), {
        calculationNote: text("calculation_note").trim() || undefined,
        otherNames: otherNamesFromLines(text("other_names")).length ? otherNamesFromLines(text("other_names")) : undefined,
      });
      const made = await createRatingAction({ name: text("name"), description: text("description"), period: text("period"), polarity: text("polarity"), submitters: f.getAll("submitters").map(String), askMe: f.get("ask_me") !== "0", askEvery: f.has("ask_every") ? f.get("ask_every") === "1" : undefined, newPeople: String(f.get("new_people") ?? ""), scalePreset: scale.preset, steps, settings });
      if (isActionError(made)) return made;
      if (onboarding) return window.location.assign(onboarding.next);
      router.push(`/metrics/${made.slug}?created=1${made.warning ? "&partly=1" : ""}${made.notAsked ? "&notasked=1" : ""}${made.peopleLeftOut ? "&left=1" : ""}${made.standInsLeftOut ? "&standin=1" : ""}`);
      return;
    }
    // Who sends the values themselves reads them from the file first; anyone else saves and hands it on.
    if (chosen === "spreadsheet" && !data.demo && f.getAll("submitters").includes(data.viewer)) {
      setFile({ metric: { id: DRAFT_ID, slug: "", name: text("name"), otherNames: otherNamesFromLines(text("other_names")), period: text("period") as Period, unit: text("unit"), unit_position: text("unit_position") as UnitPosition, decimals: Number(text("decimals") || 0) }, posted: f });
      return;
    }
    if (chosen === "spreadsheet" || system) {
      // A file's values are sent from the web form.
      if (chosen === "spreadsheet" && !f.getAll("sources").includes("web_form")) f.append("sources", "web_form");
      f.set("connect_way", chosen);
      const answer = await createMetricToConnect(f);
      if (isActionError(answer)) return answer;
      const connect = await connectData(answer.id);
      // Nothing this person may connect: the Metric's own page.
      if (!connect) return onboarding ? window.location.assign(onboarding.next) : router.push("/metrics");
      moved.current = true;
      setMade({ connect, way: chosen as ConnectWay, partly: answer.partly, newName: text("new_feed").trim() || undefined, template: text("template") || undefined });
      return;
    }
    if (chosen !== "calculated") {
      if (!onboarding) return createMetric(f);
      const answer = await createMetricToConnect(f);
      if (isActionError(answer)) return answer;
      // The Metric exists from here: a number that is refused is not a reason to make it a second time.
      const value = text("first_number").trim();
      const sent = value && f.getAll("submitters").includes(data.viewer) ? await sendFirstNumber(onboarding.workspaceId, answer.id, value) : null;
      if (sent && ("error" in sent || !sent.ok)) return setRefused("error" in sent ? sent.error : sent.detail);
      return window.location.assign(onboarding.next);
    }
    if (way === "total") {
      const made = await createTotal({ name: text("name"), description: text("description"), calculationNote: text("calculation_note") || null, otherNames: otherNamesFromLines(text("other_names")), parts: picked, from: text("from") || null, targets, targetMin: targets === "own" ? number(text("target_min")) : null, targetMax: targets === "own" ? number(text("target_max")) : null, settings: withSettings(text("settings"), { polarity: text("polarity") }) });
      if (isActionError(made)) return made;
      router.push(`/metrics/${made.slug}?created=1`);
      return;
    }
    // A period the person did not choose is that of the formula's Metrics.
    if (!period.chosen) f.set("period", "");
    const format = text("format");
    f.set("settings", withSettings(text("settings"), { format: format === "number" ? undefined : format }));
    return createDerivedMetric(null, f);
  };

  /** Creates the Metric of the waiting form. */
  const createFromFile = async (posted: FormData) => {
    const f = new FormData();
    for (const [k, v] of posted) f.append(k, v);
    if (!f.getAll("sources").includes("web_form")) f.append("sources", "web_form");
    f.set("connect_way", "spreadsheet");
    return createMetricToConnect(f);
  };

  /** Saves the Metric without values and goes on to its page, or to its connection step. `made` is the Metric where it
   * was created already (its values could not be saved): it is gone to, never created again. */
  const saveWithoutFile = (to: "page" | "connect", made: { slug: string; partly?: boolean } | null) => file && begin(async () => {
    const answer = made ?? await createFromFile(file.posted);
    if ("error" in answer) { setFile(null); return setError(answer.error); }
    if (onboarding) return window.location.assign(onboarding.next);
    const partly = answer.partly ? "partly=1" : "";
    router.push(to === "connect" ? `/metrics/${answer.slug}/connect${partly && `?${partly}`}` : `/metrics/${answer.slug}?created=1${partly && `&${partly}`}`);
  });

  const draft: DraftMetric | undefined = file ? {
    create: async () => {
      const answer = await createFromFile(file.posted);
      return isActionError(answer) ? { error: answer.error } : { id: answer.id, slug: answer.slug, partly: answer.partly };
    },
    leave: () => { setFile(null); setError(null); },
    later: (made) => saveWithoutFile("page", made),
    // Owners and Admins may have the numbers come from a live Google Sheet instead, set up on the Metric's own page.
    google: data.mayCreateFeeds && !onboarding ? (made: { slug: string; partly?: boolean } | null) => saveWithoutFile("connect", made) : undefined,
    next: onboarding?.next,
    heading: (
      <p className="[overflow-wrap:anywhere]">
        New metric: <strong>{file.metric.name}</strong> ({[file.metric.unit, `${file.metric.decimals} decimals`, `one value per ${periodWord(file.metric.period)}`].filter(Boolean).join(", ")}) · from a spreadsheet
      </p>
    ),
  } : undefined;

  const submit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (step < 3) {
      // Enter in step 1 or 2 means Next.
      if (complete(step)) go(step + 1);
      return;
    }
    if (busy || !complete(3)) return;
    const posted = new FormData(e.currentTarget);
    begin(async () => {
      setError(null);
      try {
        const answer = await create(posted);
        if (isActionError(answer)) setError(answer.error);
      } catch (thrown) {
        // A redirect is how an action says it is done; Next.js needs it to pass through.
        if ((thrown as { digest?: string }).digest?.startsWith("NEXT_")) throw thrown;
        setError(UNEXPECTED);
      }
    });
  };

  const setKind = (on: boolean) => {
    setRating(on);
    // A Rating is usually given weekly; a period the person chose stays.
    if (!period.chosen) period.suggest(on ? "week" : start.period);
  };

  const blocked = step === 3 && (rating ? !ratingsAvailable : chosen === "calculated" && (way === "formula" ? data.formulas.length === 0 : picked.length === 0));
  const label = step < 3 ? "Next" : chosen === "spreadsheet" && !data.demo && data.submitters.includes(data.viewer) ? "Next" : chosen === "spreadsheet" || system ? "Create and connect" : chosen === "someone" ? (sends ? "Save and send" : "Save") : data.isCopy ? "Create duplicate" : "Create metric";

  if (refused && onboarding) {
    return (
      <div className="max-w-2xl space-y-4">
        <p role="alert" className="text-sm text-destructive">Your Metric is saved. The number was not: {refused}</p>
        <Button type="button" className="max-sm:min-h-11" onClick={() => window.location.assign(onboarding.next)}>Go on</Button>
      </div>
    );
  }

  if (made) {
    return (
      <div className="max-w-2xl min-w-0 space-y-4">
        <h2 ref={heading} tabIndex={-1} className="text-lg font-semibold outline-none [overflow-wrap:anywhere]">✓ {made.connect.connection.name} is created</h2>
        {made.partly && <p role="status" className="text-sm text-destructive">Not everything chosen could be saved. Look over the settings on its page.</p>}
        <p className="text-muted-foreground">{made.way === "spreadsheet" ? "Now connect your spreadsheet." : "Now connect your system."}</p>
        <ConnectStep initial={made.connect} way={made.way} newName={made.newName} template={made.template} next={onboarding?.next} />
      </div>
    );
  }

  return (
    <>
    {file && draft && (
      <div className="max-w-2xl min-w-0 space-y-3">
        <SpreadsheetScreen metrics={[file.metric]} sources={[]} numberStyle={numberStyle} draft={draft} />
        {busy && <p role="status" className="text-sm text-muted-foreground">Creating…</p>}
      </div>
    )}
    {/* The form stays as it was typed while the file is read. */}
    <form ref={form} onSubmit={submit} noValidate aria-busy={busy} hidden={Boolean(file)} className="max-w-2xl space-y-4">
      {/* One press, one Metric (lib/once). */}
      <input type="hidden" name="once" value={once} />
      <input type="hidden" name="from_catalog_id" value={start.fromCatalogId ?? ""} />
      <input type="hidden" name="duplicate_of" value={start.duplicateOf ?? ""} />

      <ol aria-label="Steps" className="flex flex-wrap gap-x-4 text-sm">
        {STEPS.map((name, i) => {
          const n = i + 1;
          return (
            <li key={name}>
              <Button type="button" variant="ghost" disabled={n >= step} aria-current={n === step ? "step" : undefined} onClick={() => go(n)} className="h-auto min-h-11 gap-2 px-1 disabled:opacity-100">
                <span className={`flex size-6 items-center justify-center rounded-full text-xs ${n === step ? "bg-foreground text-background" : "bg-muted"}`}>{n < step ? <Check className="size-4" aria-label="done" /> : n}</span>
                <span className={n === step ? "font-semibold" : "text-muted-foreground"}>{name}</span>
              </Button>
            </li>
          );
        })}
      </ol>
      <h2 ref={heading} tabIndex={-1} className="text-lg font-semibold outline-none">{QUESTIONS[step - 1]}</h2>

      <div data-step="1" hidden={step !== 1} className="space-y-3">
        <div className="stock grid gap-4 rounded-[var(--radius-card)] p-5 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Label htmlFor="new-name" className="mb-1.5 block">Name</Label>
            {data.isCopy
              ? <NameField id="new-name" defaultValue={start.name} placeholder="e.g. Customer satisfaction" />
              : <NameStart defaultValue={start.name} items={catalog} own={own} packs={packs} />}
          </div>
          <UnitFormat rating={data.isCopy ? undefined : { on: rating, set: setKind }} />
          <div>
            <Label className="mb-1.5 block">How often</Label>
            <PeriodField />
          </div>
          <fieldset disabled={rating} className={rating ? "hidden" : "contents"}>
            <UnitInput />
            <UnitExample className="-mt-2 text-xs text-muted-foreground sm:col-span-2 sm:order-last" />
          </fieldset>
          <div>
            <Label htmlFor="new-polarity" className="mb-1.5 block">{rating ? "Which is better" : "Which way is good"}</Label>
            <NativeSelect id="new-polarity" name="polarity" defaultValue={start.polarity} className="w-full">
              {rating
                ? <><option value="higher">A higher Step</option><option value="lower">A lower Step</option></>
                : (Object.keys(POLARITY_LABEL) as Polarity[]).map((p) => <option key={p} value={p}>{POLARITY_LABEL[p]}</option>)}
            </NativeSelect>
          </div>
          <fieldset disabled={rating} className={rating ? "hidden" : "contents"}>
            <div>
              <Label htmlFor="new-target-min" className="mb-1.5 block">Target from (optional)</Label>
              <Input id="new-target-min" name="target_min" type="number" step="any" defaultValue={start.targetMin ?? ""} />
            </div>
            <div>
              <Label htmlFor="new-target-max" className="mb-1.5 block">Target to (optional)</Label>
              <Input id="new-target-max" name="target_max" type="number" step="any" defaultValue={start.targetMax ?? ""} />
            </div>
          </fieldset>
          {rating && <div className="sm:col-span-2"><ScaleFields scale={scale} onChange={setScale} /></div>}
        </div>
        {rating && !ratingsAvailable && <p role="status" className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--muted)] p-3 text-sm">Ratings are part of a paid plan. You can read this page, but making a Rating needs a plan that includes them. <Link href="/settings/plan" className="inline-flex min-h-11 items-center underline sm:min-h-0">See the plans</Link></p>}
        {onboarding ? onboarding.startFrom : !data.isCopy && <StartFrom items={catalog} fit={fit} money={money} numberStyle={numberStyle} fromFile={fromFile} />}
      </div>

      <div data-step="2" hidden={step !== 2} className="stock grid gap-4 rounded-[var(--radius-card)] p-5">
        <div>
          <Label htmlFor="new-description" className="mb-1.5 block">Description</Label>
          <Textarea id="new-description" name="description" defaultValue={start.description} rows={2} placeholder={rating ? "What does a Step mean?" : "What is it, and why does it matter?"} className="max-sm:text-base" />
        </div>
        <CalculationNoteField id="new-calc" defaultValue={start.calculationNote} />
        <OtherNamesField id="new-other-names" shown />
      </div>

      <div data-step="3" hidden={step !== 3}>
        <GetNumbers data={data} rating={rating} source={chosen} onSource={setSource} way={way} onWay={setWay} formula={formula} onFormula={setFormula} picked={picked} onPicked={setPicked} targets={targets} onTargets={setTargets} moreOptions={moreOptions} onSends={setSends} noCalculation={Boolean(onboarding)} firstNumber={Boolean(onboarding)} />
      </div>

      {step === 3 && <p className="text-sm text-muted-foreground">Owner: you ({ownerName}). The owner keeps the description up to date and accepts corrections to its values.</p>}
      {busy && <p role="status" className="text-sm text-muted-foreground">Creating…</p>}
      {error && <p role="alert" className="rounded-[var(--radius-card)] border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">{error}</p>}
      <div className="flex flex-wrap items-center gap-2">
        {step > 1 && <Button type="button" variant="outline" className="max-sm:min-h-11" onClick={() => go(step - 1)}>Back</Button>}
        {/* The second press of a double click must not press the button the next step puts in the same place. */}
        <PendingButton pending={busy} disabled={blocked} className="max-sm:min-h-11" onClick={(e: React.MouseEvent) => { if (e.detail > 1) e.preventDefault(); }}>{label}</PendingButton>
        {step === 1 && !onboarding && <Link href="/metrics" className={buttonVariants({ variant: "ghost", className: "max-sm:min-h-11" })}>Cancel</Link>}
      </div>
    </form>
    </>
  );
}
