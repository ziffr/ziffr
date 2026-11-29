"use client";
// "Tell people", the second step of a Pack Draft (spec 0073, ticket 4; GLOSSARY: Pack Draft, Pack, Pack Guide, Comes
// From): the name, one sentence, the author as everyone will see it, the logo, the license, where each number comes
// from and the guide. The fields for numbers, guide and logo are those of Export as Pack. The core checks everything
// and saves nothing where the result would not pass the checks of a Pack.
import { useId, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { toast } from "sonner";
import { shown, unwrap } from "@/lib/action-error";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { saveDraftAbout } from "@/app/pack-draft-actions";
import { TEXT_BUTTON, TEXT_FIELD } from "@/app/use-pack/parts";
import type { PackDraftAbout, PackDraftFieldProblem } from "@ziffr/core/pack-draft-steps";
import { GuideFields, type GuideState } from "./describe";
import { PackNumberFields, type NumberState } from "./describe-numbers";
import { PackLogoField, type LogoChoice } from "./logo-field";
import { PackTagsField } from "./tags-field";
import { stepPath } from "./draft-steps";

const LICENSES = [
  { id: "CC-BY-4.0", name: "CC BY 4.0", says: "Anyone may use, change and share it, and names you as its author." },
  { id: "MIT", name: "MIT", says: "Anyone may use, change and share it, and keeps your copyright line and the license text with it. Common for software." },
];

/** The step's form. */
export function DraftAbout({ about }: { about: PackDraftAbout }) {
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const [words, setWords] = useState({ name: about.name, summary: about.summary, author: about.author, license: about.license, tags: about.tags });
  const [logo, setLogo] = useState<LogoChoice>(about.logo ? { keep: true } : { none: true });
  const [numbers, setNumbers] = useState<NumberState>({ numbers: about.numbers, comesFrom: about.comesFrom, numberProblems: [] });
  const [guide, setGuide] = useState<GuideState>({ text: about.guide ?? { eachPart: about.contents }, include: about.guide !== null, problems: [], offers: about.installed });
  const [problems, setProblems] = useState<PackDraftFieldProblem[]>([]);
  const [pending, start] = useTransition();
  const base = useId();
  const save = (then?: string) => start(async () => {
    try {
      // A file that has no logo it may show keeps what it has unless the person chooses otherwise.
      const res = unwrap(await saveDraftAbout(about.id, { seen: about.updatedAt, ...words, logo: "none" in logo && !about.logo ? { keep: true } : logo, comesFrom: numbers.comesFrom, guide: guide.include ? guide.text : null }));
      if (res.saved) {
        setProblems([]);
        toast.success("Saved");
        if (then) router.push(then);
        return;
      }
      setProblems(res.problems);
      setNumbers((s) => ({ ...s, numberProblems: res.numbers }));
      setGuide((s) => ({ ...s, problems: res.guide }));
      toast.error("Not saved", { description: "See what to change at the fields." });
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
      <div>
        <label htmlFor={id} className="text-xs font-medium">{label}</label>
        {help && <p id={`${id}-help`} className="text-xs text-muted-foreground">{help}</p>}
        <Input id={id} className={`mt-1 ${TEXT_FIELD}`} value={words[k]} onChange={(e) => { setWords({ ...words, [k]: e.target.value }); setProblems(problems.filter((p) => p.field !== k)); }}
          aria-invalid={mine.length > 0} aria-describedby={[help ? `${id}-help` : "", mine.length ? `${id}-problem` : ""].join(" ").trim() || undefined} />
        {mine.length > 0 && <p id={`${id}-problem`} role="alert" className="mt-1 text-xs text-destructive">{mine.map((p) => `This field ${p.message}`).join(" ")}</p>}
      </div>
    );
  };
  const licenses = LICENSES.some((l) => l.id === about.license) ? LICENSES : [...LICENSES, { id: about.license, name: about.license, says: "As the file says." }];
  const whole = problemsOf("");
  return (
    <form ref={form} noValidate className="phone-fields max-w-2xl space-y-5 text-sm [overflow-wrap:anywhere]" onSubmit={(e) => { e.preventDefault(); save(stepPath(about.id, 3)); }}>
      {field("name", "Name")}
      {field("summary", "One sentence: what is it for?")}
      <PackTagsField value={words.tags} onChange={(tags) => { setWords({ ...words, tags }); setProblems(problems.filter((p) => p.field !== "tags")); }} problem={problemsOf("tags").map((p) => p.message)} />
      {field("author", "Author, as everyone sees it", "This travels with the Pack. It starts as your name; change it if the Pack comes from a team or a company.")}
      <PackLogoField themes={about.themes} value={logo} onChange={(next) => { setLogo(next); setProblems(problems.filter((p) => p.field !== "logo")); }} author={words.author} kept={about.logo} problem={problemsOf("logo").map((p) => p.message).join(" ") || undefined} />
      <PackNumberFields state={numbers} setState={setNumbers} />
      <fieldset>
        <legend className="mb-1 font-medium">License</legend>
        <ul>
          {licenses.map((l) => (
            <li key={l.id}>
              <label className="flex min-h-11 items-start gap-2 py-1">
                <input type="radio" name={`${base}-license`} value={l.id} checked={words.license === l.id} onChange={() => setWords({ ...words, license: l.id })} className="mt-0.5 accent-[var(--color-ink)]" />
                <span>{l.name}<span className="block text-xs text-muted-foreground">{l.says}</span></span>
              </label>
            </li>
          ))}
        </ul>
        {problemsOf("license").map((p, i) => <p key={i} role="alert" className="text-xs text-destructive">{p.message}</p>)}
      </fieldset>
      <div className="space-y-4"><GuideFields state={guide} setState={setGuide} /></div>
      {whole.length > 0 && <ul role="alert" className="space-y-1 font-medium text-destructive">{whole.map((p, i) => <li key={i}>{p.message}</li>)}</ul>}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" className={TEXT_BUTTON} disabled={pending}>Save and go on <ArrowRight aria-hidden /></Button>
        <Button type="button" variant="outline" className={TEXT_BUTTON} disabled={pending} onClick={() => save()}>Save</Button>
      </div>
    </form>
  );
}
