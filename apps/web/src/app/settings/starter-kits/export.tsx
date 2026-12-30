"use client";
// Export as Pack (spec 0030, GLOSSARY: Pack): pick Metrics, catalog entries, templates, View Designs and Themes of the
// Workspace, name the Pack, describe it (the Pack Guide, spec 0058, and the set-up questions, spec 0068), try its set-up
// without writing anything, and download its file. The core makes and checks the file; it holds no value and no person.
import { useState, useTransition } from "react";
import { ArrowLeft, ArrowRight, FileDown, PackagePlus, Play } from "lucide-react";
import { toast } from "sonner";
import { shown, unwrap } from "@/lib/action-error";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { exportAsPack, exportNameCheck, exportWhoDoesWhat, tryAsPack } from "@/app/pack-actions";
import { checkPackDescription, describePack } from "@/app/pack-guide-actions";
import { TEXT_BUTTON } from "@/app/use-pack/parts";
import { DescribeStep, useDescription } from "./describe";
import { PackLogoField, type LogoChoice } from "./logo-field";
import { PackTagsField } from "./tags-field";
import { TryIt } from "./try-it";
import { NamesStep, WhoStep } from "./who-and-names";
import type { WhoDoesWhat } from "@ziffr/core/pack-export-who";
import type { NameHit } from "@ziffr/core/pack-export-names";
import { PACK_LICENSES } from "@ziffr/core/pack";
import type { ExportChoice, ExportKind, ExportOptions } from "@ziffr/core/pack-export";
import type { PackExportTry } from "@ziffr/core/pack-export-try";
import type { NumberStyle } from "@ziffr/core/number-style";
import { NativeCheckbox } from "@/components/ui/native-checkbox";
import { NativeSelect } from "@/components/ui/native-select";

const GROUPS: [ExportKind, string][] = [["metrics", "Metrics, as Metric Catalog entries"], ["catalog", "Metric Catalog entries from Starter Kits"], ["dashboards", "Dashboard Templates"], ["decks", "Deck Templates"], ["workflows", "Workflow Templates"], ["designs", "View Designs"], ["themes", "Themes"], ["looks", "App Looks"], ["liveDashboards", "Dashboards, with the Metrics they show"], ["liveDecks", "Decks, with the Metrics they show"], ["liveWorkflows", "Workflows"]];

/** The Export as Pack button and its dialog. */
export function ExportPack({ options, defaultAuthor = "", viewer, numberStyle }: { options: ExportOptions; defaultAuthor?: string; viewer: string; numberStyle: NumberStyle }) {
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<ExportChoice>({});
  const [m, setM] = useState({ id: "", name: "", version: "1.0.0", summary: "", author: defaultAuthor, license: "CC-BY-4.0", tags: "" });
  const [leftOut, setLeftOut] = useState<{ name: string; why: string }[]>([]);
  const [withTags, setWithTags] = useState(true);
  // The Pack's logo (spec 0039): the logo of one of the Themes, or a picture from this computer; the server checks it again.
  const [logo, setLogo] = useState<LogoChoice>({ none: true });
  const [pending, start] = useTransition();
  // The dialog's two steps: what goes in and the Pack's name, then "Describe your Pack".
  const [step, setStep] = useState<"pick" | "who" | "describe" | "names">("pick");
  // "Who does what" for the pick, and what the person typed there; the name check's hits and what was decided on them.
  const [who, setWho] = useState<WhoDoesWhat>({ lines: [], offered: [] });
  const [positionNames, setPositionNames] = useState<Record<string, string>>({});
  const [hits, setHits] = useState<NameHit[]>([]);
  const [texts, setTexts] = useState<Record<string, string>>({});
  const [notPeople, setNotPeople] = useState<string[]>([]);
  const description = useDescription();
  const count = Object.values(picked).reduce((n, xs) => n + (xs?.length ?? 0), 0);
  const toggle = (k: ExportKind, id: number) => setPicked({ ...picked, [k]: (picked[k] ?? []).includes(id) ? picked[k]!.filter((x) => x !== id) : [...(picked[k] ?? []), id] });
  const next = () => start(async () => {
    try {
      const found = unwrap(await exportWhoDoesWhat(picked));
      description.drafted(unwrap(await describePack(m.id, picked)));
      setWho(found);
      setStep(found.lines.length ? "who" : "describe");
    } catch (e) {
      toast.error("The next step could not be opened", { description: shown(e) });
    }
  });
  // The try being walked, over the dialog, which keeps every word meanwhile.
  const [tried, setTried] = useState<PackExportTry | null>(null);
  // Whether the step's fields may go into a file; what may not is said at its field.
  const described = async () => {
    const { guide, numbers, setUp } = unwrap(await checkPackDescription(description.guide, description.comesFrom, description.setUp && { choice: picked, setUp: description.setUp }));
    description.refused(guide, numbers, setUp);
    // The first field with a problem takes the focus, so it is seen on a small screen too.
    const above = numbers.length ? `[data-number-field="${CSS.escape(numbers[0].ref)}"]` : guide.length ? `[data-guide-field="${guide[0].section ?? "whatItsFor"}"]` : null;
    // Of the set-up questions the first on the page: the checks answer in the file's order.
    const first = above ? document.querySelector<HTMLElement>(above) : [...document.querySelectorAll<HTMLElement>("[data-set-up-field]")].find((e) => setUp.some((p) => p.field === e.dataset.setUpField));
    first?.focus();
    return !above && !setUp.length;
  };
  const file = () => [{ ...m, ...("data" in logo || "themeId" in logo ? { logo } : {}) }, picked, withTags, { guide: description.guide, comesFrom: description.comesFrom, setUp: description.setUp,
    positions: who.lines.flatMap((l) => (positionNames[l.id]?.trim() ? [{ line: l.id, name: positionNames[l.id].trim() }] : [])),
    names: { texts: Object.entries(texts).map(([path, text]) => ({ path, text })), notPeople } }] as const;
  const tryIt = () => start(async () => {
    try {
      if (await described()) setTried(unwrap(await tryAsPack(...file())));
    } catch (e) {
      toast.error("It cannot be tried yet", { description: shown(e) });
    }
  });
  const make = () => start(async () => {
    try {
      if (step === "describe" && !(await described())) return;
      const found = unwrap(await exportNameCheck(...file()));
      setHits(found);
      // Nothing is downloaded while a text still names a person or a Group.
      if (found.length) return setStep("names");
      const res = unwrap(await exportAsPack(...file()));
      const url = URL.createObjectURL(new Blob([res.text], { type: "application/json" }));
      const a = Object.assign(document.createElement("a"), { href: url, download: res.fileName });
      a.click();
      URL.revokeObjectURL(url);
      setLeftOut(res.leftOut);
      toast.success(`${res.fileName} downloaded`, { description: res.leftOut.length ? `${res.leftOut.length} item${res.leftOut.length === 1 ? "" : "s"} stayed out; see why below.` : "Check it with npx @ziffr/pack check, then share or publish it." });
    } catch (e) {
      toast.error("No Starter Kit made", { description: shown(e) });
    }
  });
  const field = (k: keyof typeof m, label: string, placeholder: string) => (
    <label className="block text-xs font-medium">{label}<Input value={m[k]} onChange={(e) => setM({ ...m, [k]: e.target.value })} placeholder={placeholder} className="mt-1" /></label>
  );
  return (
    <section aria-labelledby="export-pack">
      <h2 id="export-pack" className="text-sm font-medium">Export as Starter Kit</h2>
      <p className="mb-2 text-sm text-muted-foreground">Make a Starter Kit of things in this Workspace to share or publish. It holds their descriptions and layouts, never a value or a person.</p>
      <Button variant="outline" onClick={() => { setStep("pick"); setTexts({}); setNotPeople([]); setOpen(true); }}><PackagePlus aria-hidden /> Export as Starter Kit…</Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent size="lg" className="flex flex-col">
          <DialogTitle>{{ pick: "Export as Starter Kit", who: "Who does what", describe: "Describe your Starter Kit", names: "Check the words" }[step]}</DialogTitle>
          {/* The explanation scrolls with the step: fixed above it, it would leave little room on a small phone. */}
          <div key={step} className="-mx-1 min-h-0 flex-1 space-y-4 overflow-y-auto px-1 text-sm">
            <DialogDescription>{step === "who" ? "Name a Position for each line, such as a job title, or leave it empty. The same name on two lines makes them one Position. The names of people and Groups shown here never go into the file." : step === "names" ? "These texts name a person or a Group of this Workspace. Change them for this file, or confirm the word is not about a person. What you write here changes only the file." : step === "describe" ? "Say where each number comes from and, if you like, what the Starter Kit is for and how to start. Whoever gets it reads this before installing and in Help." : "Pick what goes in and name the Starter Kit. Words you wrote in templates go in as written; words with web addresses or markup, images and drawings stay out, and so does every logo but the one you choose below, and Ziffr says so."}</DialogDescription>
            {step === "who" ? <WhoStep who={who} names={positionNames} onChange={setPositionNames} />
              : step === "names" ? <NamesStep hits={hits} texts={texts} notPeople={notPeople} onText={(path, text) => setTexts((t) => ({ ...t, [path]: text }))} onNotPeople={setNotPeople} />
              : step === "describe" ? <DescribeStep state={description.state} setState={description.setState} /> : <>
            <div className="grid gap-3 sm:grid-cols-2">
              {field("name", "Name", "e.g. SaaS metrics")}
              {field("id", "Id: your handle and a slug", "e.g. northwind/saas-metrics")}
              {field("version", "Version", "1.0.0")}
              {field("author", "Author", "Your name or your company")}
              <div className="sm:col-span-2">{field("summary", "Summary", "One line: what it is for")}</div>
              <label className="block text-xs font-medium">License
                <NativeSelect value={m.license} onChange={(e) => setM({ ...m, license: e.target.value })} className="mt-1 w-full">
                  {PACK_LICENSES.map((l) => <option key={l} value={l}>{l}</option>)}
                </NativeSelect>
              </label>
              <div className="sm:col-span-2"><PackTagsField value={m.tags} onChange={(tags) => setM({ ...m, tags })} /></div>
            </div>
            {GROUPS.filter(([k]) => options[k].length).map(([k, label]) => (
              <fieldset key={k} className="min-w-0">
                <legend className="mb-1 text-xs font-medium">{label}</legend>
                <ul className="grid grid-cols-1 gap-1 sm:grid-cols-2">
                  {options[k].map((o) => (
                    <li key={o.id}><label className="flex items-start gap-2 max-md:min-h-11 max-md:py-3"><NativeCheckbox checked={(picked[k] ?? []).includes(o.id)} onChange={() => toggle(k, o.id)} className="mt-0.5" /><span className="min-w-0 [overflow-wrap:anywhere]">{o.name}{o.detail && <span className="block text-xs text-muted-foreground">{o.detail}</span>}</span></label></li>
                  ))}
                </ul>
              </fieldset>
            ))}
            {options.hierarchies.length > 0 && (
              <fieldset className="min-w-0">
                <legend className="mb-1 text-xs font-medium">Hierarchies, with their numbers but no Owners or values</legend>
                <ul className="grid grid-cols-1 gap-1 sm:grid-cols-2">
                  {options.hierarchies.map((o) => (
                    <li key={o.id}><label className="flex items-start gap-2 max-md:min-h-11 max-md:py-3"><NativeCheckbox checked={(picked.hierarchies ?? []).includes(o.id)} onChange={() => setPicked({ ...picked, hierarchies: (picked.hierarchies ?? []).includes(o.id) ? picked.hierarchies!.filter((x) => x !== o.id) : [...(picked.hierarchies ?? []), o.id] })} className="mt-0.5" /><span className="min-w-0 [overflow-wrap:anywhere]">{o.name}<span className="block text-xs text-muted-foreground">{o.detail}</span></span></label></li>
                  ))}
                </ul>
              </fieldset>
            )}
            <PackLogoField themes={options.themes.filter((t) => t.hasLogo)} value={logo} onChange={setLogo} author={m.author} />
            {options.metrics.length > 0 && (
              <label className="flex items-start gap-2 text-xs max-md:min-h-11 max-md:py-2"><NativeCheckbox checked={withTags} onChange={(e) => setWithTags(e.target.checked)} className="mt-0.5" /><span>Carry the Tags of the Metrics you pick<span className="block text-muted-foreground">Up to 5 per entry, only Tags you see on those Metrics. Untick to leave them out.</span></span></label>
            )}
            </>}
            {leftOut.length > 0 && (
              <div role="status" className="rounded-[var(--radius-control)] bg-muted p-2.5 text-xs">
                <p className="font-medium">Stayed out of the last file</p>
                <ul className="mt-1 list-disc pl-4">{leftOut.map((l, i) => <li key={i}>{l.name}: {l.why}</li>)}</ul>
              </div>
            )}
          </div>
          <div className="flex flex-wrap justify-end gap-2">
            {step === "describe"
              ? <>
                  <Button variant="outline" className={TEXT_BUTTON} onClick={() => setStep(who.lines.length ? "who" : "pick")} autoFocus><ArrowLeft aria-hidden /> Back</Button>
                  <Button variant="outline" className={TEXT_BUTTON} disabled={pending} onClick={tryIt}><Play aria-hidden /> Try it</Button>
                  <Button className={TEXT_BUTTON} disabled={pending} onClick={make}><FileDown aria-hidden /> Download Starter Kit</Button>
                </>
              : step === "names"
              ? <>
                  <Button variant="outline" className={TEXT_BUTTON} onClick={() => setStep("describe")}><ArrowLeft aria-hidden /> Back</Button>
                  <Button className={TEXT_BUTTON} disabled={pending} onClick={make}><FileDown aria-hidden /> Check again and download</Button>
                </>
              : step === "who"
              ? <>
                  <Button variant="outline" className={TEXT_BUTTON} onClick={() => setStep("pick")}><ArrowLeft aria-hidden /> Back</Button>
                  <Button className={TEXT_BUTTON} onClick={() => setStep("describe")}>Next: describe it <ArrowRight aria-hidden /></Button>
                </>
              : <>
                  <Button variant="outline" className={TEXT_BUTTON} onClick={() => setOpen(false)}>Close</Button>
                  <Button className={TEXT_BUTTON} disabled={!count || !m.name.trim() || !m.id.trim() || pending} onClick={next}>Next: describe it <ArrowRight aria-hidden /></Button>
                </>}
          </div>
          {tried && <TryIt made={tried} viewer={viewer} numberStyle={numberStyle} onClose={() => setTried(null)} />}
        </DialogContent>
      </Dialog>
    </section>
  );
}
