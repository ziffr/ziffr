"use client";
// The first screen of a guided Pack set-up (spec 0068; GLOSSARY: Pack, Preview, Sample Data): the Pack's name and one
// sentence, its first dashboard drawn with Sample Data (without one, its deck's first slides), "Use this Starter Kit", what
// happens and what the person needs. For a Pack not installed yet it is the Pack's Preview as the Packs page shows it,
// with the button in Install's place. A Pack with nothing to ask about is added from here, its Hierarchies made with it. The drawing holds made-up numbers only, never the Workspace's.
import { ComingFlows, flowsMark } from "@/app/kit-offers/flow-list";
import type { LimitHelp } from "@ziffr/core/limit-words";
import { LimitWay } from "@/components/limit-way";
import { useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { ScreenHeading } from "@/app/first-steps/parts";
import { PartnerContact, PartnerPrice } from "@/app/settings/starter-kits/partner-offer";
import { PackPreviewView } from "@/app/settings/starter-kits/preview-view";
import { PHONE_ACTIONS, PHONE_BUTTON } from "@/app/setup/phone";
import { DashboardTemplatePreview } from "@/components/preview";
import { SlidesPreview } from "@/components/slide-preview";
import { Button } from "@/components/ui/button";
import { shown } from "@/lib/action-error";
import type { NumberStyle } from "@ziffr/core/number-style";
import { packSample } from "@ziffr/core/pack-sample";
import type { PackStartDrawing, PackStartOptions } from "@ziffr/core/pack-start";
import type { StartStep } from "@ziffr/core/pack-start-steps";
import type { PackPreview } from "@ziffr/core/packs";
import { useBoxSize } from "@/views/use-box-size";
import { Lines, NOTE, Tick } from "./parts";
import { namesWords } from "./providers";

// As in the Pack's Preview: narrower than this, a dashboard's first widgets are shown one below the other.
const SCALED_FROM = 520;
const STACKED_WIDGETS = 3;

type Look = { viewer: string; numberStyle: NumberStyle };

/** What the Pack draws before it is set up: its dashboard, or else its deck's first slides. */
function PackDrawing({ drawing, viewer, numberStyle }: Look & { drawing: PackStartDrawing }) {
  const [box, { w }] = useBoxSize<HTMLDivElement>();
  const own = useMemo(() => packSample(drawing.sample.pack, drawing.sample.metrics), [drawing.sample]);
  const { dashboard, deck } = drawing;
  if (!dashboard && !deck) return null;
  return (
    <figure className="space-y-1.5">
      <figcaption className="text-xs text-muted-foreground">{dashboard ? <>The dashboard &ldquo;{dashboard.name}&rdquo;, drawn with Sample Data.</> : <>The first slides of &ldquo;{deck!.name}&rdquo;, drawn with Sample Data.</>}</figcaption>
      <div ref={box} className="min-w-0">
        {dashboard
          ? <DashboardTemplatePreview template={dashboard} viewer={viewer} numberStyle={numberStyle} width={w || undefined} pack={own} stacked={w > 0 && w < SCALED_FROM ? STACKED_WIDGETS : undefined} />
          : <SlidesPreview deck={{ slots: deck!.slots, body: { slides: deck!.slides } }} pack={own} viewer={viewer} numberStyle={numberStyle} />}
      </div>
    </figure>
  );
}

/** The button that makes the Hierarchies of an installed Pack that has nothing else to set up. */
function SetUpHierarchies({ run }: { run: () => Promise<void> }) {
  const [pending, start] = useTransition();
  const press = () => start(async () => {
    try {
      await run();
    } catch (e) {
      toast.error("Not set up", { description: shown(e) });
    }
  });
  return <Button type="button" className={`${PHONE_BUTTON} sm:px-6`} disabled={pending} onClick={press}>Set it up</Button>;
}

/** What has to be confirmed before a Pack not installed yet is added. */
type AddConfirms = Pick<PackStartOptions, "assistantTexts" | "partner" | "terms" | "flows">;
/** What was ticked, sent with the install; the server checks every one again. */
export type AddConfirmed = { assistantTexts: boolean; shareContact?: string; terms?: string; fileMark?: string; flows?: string };

/** The button that adds a Pack with nothing to ask about, with the confirmations the set-up would ask at "Set it up". */
function AddToWorkspace({ confirms, blocked, label, onAdd }: { confirms: AddConfirms; blocked: boolean; label: string; onAdd: (confirmed: AddConfirmed) => Promise<void> }) {
  const [read, setRead] = useState(false);
  const [share, setShare] = useState(false);
  const [terms, setTerms] = useState(false);
  const [pending, start] = useTransition();
  const texts = confirms.assistantTexts;
  const ready = !blocked && (read || !texts.length) && (terms || !confirms.terms) && (share || !(confirms.terms && confirms.partner));
  const press = () => start(async () => {
    try {
      await onAdd({ assistantTexts: read, shareContact: share ? confirms.partner : undefined, terms: terms ? confirms.terms?.mark : undefined, flows: flowsMark(confirms.flows) });
    } catch (e) {
      toast.error("Not added", { description: shown(e) });
    }
  });
  return (
    <div className="space-y-3">
      {!blocked && texts.length > 0 && (
        <div className="rounded-[var(--radius-control)] border border-input p-2.5">
          <p className="font-medium">Words aimed at AI assistants</p>
          <p className="text-xs text-muted-foreground">These texts read like instructions to an assistant. Read them before you add the Starter Kit.</p>
          <ul className="mt-1 space-y-1 text-xs break-words">{texts.map((t) => <li key={t.path}><code>{t.path}</code>: &ldquo;{t.text}&rdquo;</li>)}</ul>
          <Tick title="I read the words aimed at assistants." checked={read} onChange={setRead} />
        </div>
      )}
      {!blocked && confirms.terms && <PartnerPrice terms={confirms.terms} checked={terms} onChange={setTerms} />}
      {!blocked && confirms.partner && <PartnerContact partner={confirms.partner} required={Boolean(confirms.terms)} checked={share} onChange={setShare} />}
      {!blocked && <ComingFlows flows={confirms.flows} />}
      <Button type="button" className={`${PHONE_BUTTON} sm:px-6`} disabled={!ready || pending} onClick={press}>{label}</Button>
    </div>
  );
}

type Props = Look & {
  step: Extract<StartStep, { step: "preview" }>;
  /** The Pack's whole Preview, where there is one: a Pack not installed yet. */
  view: PackPreview | null;
  drawing: PackStartDrawing | null;
  /** The key of the dashboard drawn, so the list below does not draw it again. */
  drawn?: string;
  blocked: string | null;
  /** Set where `blocked` is a limit. */
  limitHelp?: LimitHelp;
  /** What an earlier try made, which is kept. */
  unfinished: string[] | null;
  onUse: () => void;
  /** Adds a Pack with nothing to set up; left out once it is in the Workspace. */
  add?: { confirms: AddConfirms; run: (confirmed: AddConfirmed) => Promise<void> };
  /** The Hierarchies of a Pack. */
  hierarchies?: PackStartOptions["hierarchies"];
  /** Makes them for a Pack that is in the Workspace already. */
  setUp?: () => Promise<void>;
  /** Where Ziffr does it all with one button, without a program: that button's words. */
  button?: string;
  /** The way back out: the address of a page, or, where the screens stand over one, what closes them. */
  exit: string | (() => void);
};

const EXIT = "inline-flex min-h-11 items-center justify-center text-sm underline underline-offset-4 sm:min-h-9";

/** The Preview, with "Use this Starter Kit". */
export function PreviewScreen({ step, view, drawing, drawn, viewer, numberStyle, blocked, limitHelp, unfinished, onUse, hierarchies, setUp, add, exit, button }: Props) {
  const drawingNode = drawing && <PackDrawing drawing={drawing} viewer={viewer} numberStyle={numberStyle} />;
  const makes = Boolean(hierarchies?.missing && !hierarchies.refusal);
  const named = hierarchies && `the ${hierarchies.names.length === 1 ? "Hierarchy" : "Hierarchies"} ${hierarchies.names.map((n) => `“${n}”`).join(", ")}`;
  const nothing = makes
    ? `This Starter Kit brings ${named}. Setting it up makes ${hierarchies!.names.length === 1 ? "it" : "them"}, and you own every Item.`
    : add ? "This Starter Kit has nothing to set up. Add it to your Workspace to use what it brings." : "There is nothing to set up: this Starter Kit is in your Workspace.";
  const actions = (
    <div className="space-y-5">
      {button && <p className={NOTE}>No program and no key needed: <a href="/settings/usage" className="inline-flex min-h-11 items-center font-medium underline underline-offset-4">{button}</a> on the Usage page does all of this in one step.</p>}
      {unfinished && !blocked && <p className={NOTE}>You started this before. Made so far: {namesWords(unfinished)}. To finish it, name the same people as before; only what is missing is made.</p>}
      {blocked && <p role="alert" className={NOTE}>{blocked}</p>}
      {blocked && limitHelp && <LimitWay help={limitHelp} />}
      {!step.setsUp && !blocked && <p className={NOTE}>{nothing}</p>}
      {step.setsUp && makes && !blocked && <p className={NOTE}>It brings {named}. Setting it up makes {hierarchies!.names.length === 1 ? "it" : "them"}, and you own every Item.</p>}
      {!blocked && hierarchies?.refusal && <p className={NOTE}>It brings {named}, left out here. {hierarchies.refusal}</p>}
      {!step.setsUp && add && <AddToWorkspace confirms={add.confirms} blocked={blocked !== null} label={makes ? "Add and set up" : "Add to my Workspace"} onAdd={add.run} />}
      {!step.setsUp && !add && setUp && makes && !blocked && <SetUpHierarchies run={setUp} />}
      <div className={PHONE_ACTIONS}>
        {step.setsUp && <Button type="button" className={`${PHONE_BUTTON} sm:px-6`} disabled={blocked !== null} onClick={onUse}>{unfinished ? "Finish setting up" : "Use this Starter Kit"}</Button>}
        {/* A plain link: the app around the Packs page is not drawn here, so it is loaded anew. */}
        {typeof exit === "string" ? <a href={exit} className={EXIT}>All Starter Kits</a> : <Button type="button" variant="link" size="text" onClick={exit} className={EXIT}>Close</Button>}
      </div>
      <Lines title={step.heading} items={step.happens} />
      <Lines title="You need" items={step.needs} />
    </div>
  );
  return (
    <>
      <ScreenHeading title={step.name}>{step.line || undefined}</ScreenHeading>
      {view
        ? <PackPreviewView preview={view} viewer={viewer} numberStyle={numberStyle} use={{ drawing: drawingNode, drawn, actions }} />
        : <div className="space-y-5">{drawingNode}{actions}</div>}
    </>
  );
}
