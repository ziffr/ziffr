"use client";
// "Tell people", the second step of a Pack Draft (spec 0073, ticket 4; GLOSSARY: Pack Draft, Pack, Pack Guide, Comes
// From): the name, one sentence, the author as everyone will see it, the logo, the license, where each number comes
// from and the guide. The fields for numbers, guide and logo are those of Export as Pack. The core checks everything
// and saves nothing where the result would not pass the checks of a Pack.
import { useEffect, useId, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { toast } from "sonner";
import { shown, unwrap } from "@/lib/action-error";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { saveDraftAbout } from "@/app/pack-draft-actions";
import { TEXT_BUTTON, TEXT_FIELD } from "@/app/use-pack/parts";
import type { PackDraftAbout, PackDraftFieldProblem } from "@ziffr/core/pack-draft-steps";
import { GuideFields, type GuideState } from "./describe";
import { PackNumberFields, type NumberState } from "./describe-numbers";
import { PackLogoField, type LogoChoice } from "./logo-field";
import { PackTagsField } from "./tags-field";
import { LONG_BUTTON, stepPath } from "./draft-steps";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";

const LICENSES = [
  { id: "CC-BY-4.0", name: "CC BY 4.0", says: "Anyone may use, change and share it, and names you as its author." },
  { id: "MIT", name: "MIT", says: "Anyone may use, change and share it, and keeps your copyright line and the license text with it. Common for software." },
];

/** The fields under "Logo, Tags, number sources, license and guide", by the id a link to them names. */
const FOLDED = ["field-tags", "field-logo", "field-numbers", "field-license", "field-guide"];
const SAID: Record<string, string> = { name: "Name", summary: "One sentence", author: "Author", tags: "Tags", logo: "Logo", numbers: "Where the numbers come from", license: "License", guide: "The guide" };

/** The step's form. */
export function DraftAbout({ about }: { about: PackDraftAbout }) {
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const [words, setWords] = useState({ name: about.name, summary: about.summary, author: about.author, license: about.license, tags: about.tags });
  const [logo, setLogo] = useState<LogoChoice>(about.logo ? { keep: true } : { none: true });
  const [numbers, setNumbers] = useState<NumberState>({ numbers: about.numbers, comesFrom: about.comesFrom, numberProblems: [] });
  const [templates, setTemplates] = useState(about.feedTemplates);
  const [guide, setGuide] = useState<GuideState>({ text: about.guide ?? { eachPart: about.contents }, include: about.guide !== null, problems: [], offers: about.installed });
  const [problems, setProblems] = useState<PackDraftFieldProblem[]>([]);
  const [pending, start] = useTransition();
  const base = useId();
  const more = useRef<HTMLDetailsElement>(null);
  // A link to something folded away opens the fold.
  useEffect(() => {
    const at = window.location.hash.slice(1);
    if (!FOLDED.includes(at) || !more.current) return;
    more.current.open = true;
    document.getElementById(at)?.scrollIntoView();
  }, []);
  const save = (then?: string) => start(async () => {
    try {
      // A file that has no logo it may show keeps what it has unless the person chooses otherwise.
      const res = unwrap(await saveDraftAbout(about.id, { seen: about.updatedAt, ...words, logo: "none" in logo && !about.logo ? { keep: true } : logo, comesFrom: numbers.comesFrom, feedTemplates: Object.fromEntries(about.numbers.map((n) => [n.ref, templates[n.ref] ?? ""])), guide: guide.include ? guide.text : null }));
      if (res.saved) {
        setProblems([]);
        toast.success("Saved");
        if (then) router.push(then);
        return;
      }
      setProblems(res.problems);
      setNumbers((s) => ({ ...s, numberProblems: res.numbers }));
      setGuide((s) => ({ ...s, problems: res.guide }));
      if (more.current && (res.numbers.length || res.guide.length || res.problems.some((p) => FOLDED.includes(`field-${p.field}`)))) more.current.open = true;
      toast.error("Not saved", { description: "See the list above the buttons." });
      // The first field with a problem takes the focus, once it is marked.
      requestAnimationFrame(() => form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
    } catch (e) {
      toast.error("Not saved", { description: shown(e) });
    }
  });
  const problemsOf = (field: string) => problems.filter((p) => p.field === field);
  const field = (k: "name" | "summary" | "author", label: string, help?: string) => {
    const id = `${base}-${k}`;
    const mine = problemsOf(k);
    return (
      <div id={`field-${k}`}>
        <label htmlFor={id} className="text-xs font-medium">{label}</label>
        {help && <p id={`${id}-help`} className="text-xs text-muted-foreground">{help}</p>}
        <Input id={id} className={`mt-1 ${TEXT_FIELD}`} value={words[k]} onChange={(e) => { setWords({ ...words, [k]: e.target.value }); setProblems(problems.filter((p) => p.field !== k)); }}
          aria-invalid={mine.length > 0} aria-describedby={[help ? `${id}-help` : "", mine.length ? `${id}-problem` : ""].join(" ").trim() || undefined} />
        {mine.length > 0 && <p id={`${id}-problem`} role="alert" className="mt-1 text-xs text-destructive">{mine.map((p) => `This field ${p.message}`).join(" ")}</p>}
      </div>
    );
  };
  const licenses = LICENSES.some((l) => l.id === about.license) ? LICENSES : [...LICENSES, { id: about.license, name: about.license, says: "As the file says." }];
  // Everything that stopped the save, listed before the buttons, each with the way to its field.
  const stopped = [
    ...problems.map((p) => ({ field: p.field, message: p.message })),
    ...numbers.numberProblems.map((p) => ({ field: "numbers", message: p.message })),
    ...guide.problems.map((p) => ({ field: "guide", message: p.message })),
  ];
  const openFold = (at: string) => { if (more.current && FOLDED.includes(at)) more.current.open = true; };
  return (
    <form ref={form} noValidate className="phone-fields max-w-2xl space-y-5 text-sm [overflow-wrap:anywhere]" onSubmit={(e) => { e.preventDefault(); save(stepPath(about.id, 3)); }}>
      {field("name", "Name", "People find your Starter Kit by it.")}
      {field("summary", "One sentence: what is it for?", "People read it before they open your Starter Kit.")}
      {field("author", "Author, as everyone sees it", "Everyone who sees the Starter Kit reads this. Type your name, your team’s or your company’s.")}
      <details ref={more}>
        <summary className="cursor-pointer py-3 font-medium">Logo, Tags, number sources, license and guide (you can leave them as they are)</summary>
        <div className="space-y-5 pt-2">
      <div id="field-tags"><PackTagsField value={words.tags} onChange={(tags) => { setWords({ ...words, tags }); setProblems(problems.filter((p) => p.field !== "tags")); }} problem={problemsOf("tags").map((p) => p.message)} /></div>
      <div id="field-logo"><PackLogoField themes={about.themes} value={logo} onChange={(next) => { setLogo(next); setProblems(problems.filter((p) => p.field !== "logo")); }} author={words.author} kept={about.logo} problem={problemsOf("logo").map((p) => p.message).join(" ") || undefined} /></div>
      <div id="field-numbers"><PackNumberFields state={numbers} setState={setNumbers} templates={{ chosen: templates, choose: (ref, template) => setTemplates((s) => ({ ...s, [ref]: template })) }} /></div>
      <fieldset id="field-license">
        <legend className="mb-1 font-medium">License</legend>
        <p className="text-xs text-muted-foreground">It says what others may do with your Starter Kit.</p>
        <RadioGroup aria-label="License" name={`${base}-license`} value={words.license} onValueChange={(v) => setWords({ ...words, license: String(v) })} className="gap-0">
          {licenses.map((l) => (
            <label key={l.id} className="flex min-h-11 items-start gap-2 py-1">
              <RadioGroupItem value={l.id} className="mt-0.5" />
              <span>{l.name}<span className="block text-xs text-muted-foreground">{l.says}</span></span>
            </label>
          ))}
        </RadioGroup>
        {problemsOf("license").map((p, i) => <p key={i} role="alert" className="text-xs text-destructive">{p.message}</p>)}
      </fieldset>
      <div id="field-guide" className="space-y-4"><GuideFields state={guide} setState={setGuide} /></div>
        </div>
      </details>
      {stopped.length > 0 && (
        <div role="alert" className="space-y-1 text-destructive">
          <p className="font-medium">Nothing was saved. Change {stopped.length === 1 ? "this" : "these"} first:</p>
          <ul>
            {stopped.map((p, i) => (
              <li key={i}>
                {p.field ? `${SAID[p.field] ?? p.field}: ` : ""}{p.message}
                {SAID[p.field] && <> <a href={`#field-${p.field}`} onClick={() => openFold(`field-${p.field}`)} className="inline-flex min-h-11 items-center text-foreground underline md:min-h-0">Go to {SAID[p.field]}</a></>}
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" className={cn(TEXT_BUTTON, LONG_BUTTON)} disabled={pending}>Save and go to step 3: Set-up questions <ArrowRight aria-hidden /></Button>
        <Button type="button" variant="outline" className={TEXT_BUTTON} disabled={pending} onClick={() => save()}>Save and stay here</Button>
      </div>
    </form>
  );
}
