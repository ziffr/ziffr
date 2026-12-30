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
import { packWorksWith } from "@ziffr/pack/classify";
import { CardCover, CardTitle, PublisherName } from "./marketplace-card";
import { KitTags } from "./kit-tags";
import { PackLogo } from "./pack-logo";
import { GroupTitle, Numbered, SeenBeside, SeenPart, Spot } from "./draft-seen";

const LICENSES = [
  { id: "CC-BY-4.0", name: "CC BY 4.0", says: "Anyone may use, change and share it, and names you as its author." },
  { id: "MIT", name: "MIT", says: "Anyone may use, change and share it, and keeps your copyright line and the license text with it. Common for software." },
];

/** The logo's words here: the card carries no logo, the kit's page does. */
const LOGO_HELP = "Shown with the Author on the kit’s page. PNG, JPEG or plain SVG, at most 128 KB and 512 pixels a side. Use only a logo you may share.";
const BY_WORDS = { person: "a person is asked", system: "another system sends it", target: "set once as a target" };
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
  const [at, setAt] = useState<string | null>(null);
  const [picture, setPicture] = useState<string | null>(about.logo);
  // A link from another step names a field: it is shown once the page is drawn.
  useEffect(() => {
    const name = window.location.hash.slice(1);
    if (name) document.getElementById(name)?.scrollIntoView();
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
  const systems = about.numbers.flatMap((n) => {
    const from = numbers.comesFrom[n.ref];
    return from?.by === "system" ? [{ ref: n.ref, system: from.system, template: templates[n.ref] }] : [];
  });
  // The same words the Marketplace derives from the file for "Works with".
  const worksWith = packWorksWith({
    contents: { metrics: systems.map((x) => ({ key: x.ref, comesFrom: { by: "system" as const, system: x.system } })) },
    feeds: systems.flatMap((x) => (x.template ? [{ template: x.template, fills: [x.ref] }] : [])),
  } as unknown as Parameters<typeof packWorksWith>[0]);
  const author = words.author.trim() || "Author";
  const name = words.name.trim() || "Name";
  const sentence = about.setUpLine || words.summary.trim() || "One sentence";
  const tags = words.tags.split(",").map((t) => t.trim()).filter(Boolean).slice(0, 5);
  const license = licenses.find((l) => l.id === words.license)?.name ?? words.license;
  const guideText = guide.include ? Object.values(guide.text).find((v): v is string => typeof v === "string" && v.trim() !== "") : undefined;
  const preview = (
    <>
      <SeenPart title="Its card in the list">
        <CardCover logo={null} without="Your picture goes here" />
        <Spot n={1} on={at === "name"}><CardTitle name={name} /></Spot>
        <Spot n={3} on={at === "author"}><p className="text-xs text-muted-foreground"><PublisherName listing={{ author }} kit={{ author: "community" }} /></p></Spot>
        <Spot n={2} on={at === "summary"}>
          <p className="text-xs text-muted-foreground">{sentence}</p>
          {about.setUpLine && <p className="text-xs text-muted-foreground italic">Your sentence from step 3 shows here instead.</p>}
        </Spot>
        <Spot n={5} on={at === "tags"}>{tags.length ? <KitTags tags={tags} /> : <p className="text-xs text-muted-foreground">No tags</p>}</Spot>
        <p className="text-xs text-muted-foreground">You add the picture on the Marketplace, after you publish.</p>
      </SeenPart>
      <SeenPart title="When they open it">
        <Spot n={1} on={at === "name"}><p className="font-semibold">{name}</p></Spot>
        <Spot n={4} on={at === "logo"}>
          <div className="flex flex-wrap items-center gap-2"><PackLogo src={picture} author={author} /><p className="text-xs">by {author}</p></div>
        </Spot>
        <Spot n={2} on={at === "summary"}><p className="text-xs">{words.summary.trim() || "One sentence"}</p></Spot>
        {about.numbers.length > 0 && (
          <Spot n={6} on={at === "numbers"}>
            <p className="text-xs">Works with: {worksWith.join(", ") || <span className="text-muted-foreground">no system named</span>}</p>
            <ul className="text-xs text-muted-foreground">
              {about.numbers.slice(0, 3).map((n) => <li key={n.ref}>{n.name}: {BY_WORDS[numbers.comesFrom[n.ref]?.by ?? "person"]}</li>)}
              {about.numbers.length > 3 && <li>and {about.numbers.length - 3} more</li>}
            </ul>
          </Spot>
        )}
        <Spot n={7} on={at === "license"}><p className="text-xs">Licence: {license}</p></Spot>
      </SeenPart>
      <SeenPart title="On its page, and under Help after adding">
        <Spot n={8} on={at === "guide"}>
          {guideText ? <p className="line-clamp-3 text-xs whitespace-pre-line">{guideText}</p> : <p className="text-xs text-muted-foreground">No guide</p>}
        </Spot>
      </SeenPart>
    </>
  );
  return (
    <SeenBeside preview={preview} onAt={setAt}>
    <form ref={form} noValidate className="phone-fields space-y-6 text-sm [overflow-wrap:anywhere]" onSubmit={(e) => { e.preventDefault(); save(stepPath(about.id, 3)); }}>
      <section className="space-y-4">
        <GroupTitle>Its card in the list</GroupTitle>
        <p className="text-xs text-muted-foreground">Search looks at the name, sentence, author and tags.</p>
        <Numbered n={1} at="name">{field("name", "Name")}</Numbered>
        <Numbered n={2} at="summary">{field("summary", "One sentence: what is it for?")}</Numbered>
        <Numbered n={3} at="author">{field("author", "Author, as everyone sees it", "Your name, team or company. Everyone reads it.")}</Numbered>
        <Numbered n={4} at="logo"><div id="field-logo"><PackLogoField themes={about.themes} value={logo} help={LOGO_HELP} onShown={setPicture} onChange={(next) => { setLogo(next); setProblems(problems.filter((p) => p.field !== "logo")); }} author={words.author} kept={about.logo} problem={problemsOf("logo").map((p) => p.message).join(" ") || undefined} /></div></Numbered>
        <Numbered n={5} at="tags"><div id="field-tags"><PackTagsField value={words.tags} onChange={(tags) => { setWords({ ...words, tags }); setProblems(problems.filter((p) => p.field !== "tags")); }} problem={problemsOf("tags").map((p) => p.message)} /></div></Numbered>
      </section>
      <section className="space-y-4 border-t border-border pt-4">
        <GroupTitle>What they should know before adding it</GroupTitle>
        {about.numbers.length > 0 && <Numbered n={6} at="numbers"><div id="field-numbers"><PackNumberFields state={numbers} setState={setNumbers} templates={{ chosen: templates, choose: (ref, template) => setTemplates((s) => ({ ...s, [ref]: template })) }} /></div></Numbered>}
        <Numbered n={7} at="license">
          <fieldset id="field-license">
            <legend className="mb-1 font-medium">License</legend>
            <p className="text-xs text-muted-foreground">What others may do with it.</p>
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
        </Numbered>
      </section>
      <section className="space-y-4 border-t border-border pt-4">
        <GroupTitle>Help they get after adding it</GroupTitle>
        <Numbered n={8} at="guide"><div id="field-guide" className="space-y-4"><GuideFields state={guide} setState={setGuide} /></div></Numbered>
      </section>
      {stopped.length > 0 && (
        <div role="alert" className="space-y-1 text-destructive">
          <p className="font-medium">Nothing was saved. Change {stopped.length === 1 ? "this" : "these"} first:</p>
          <ul>
            {stopped.map((p, i) => (
              <li key={i}>
                {p.field ? `${SAID[p.field] ?? p.field}: ` : ""}{p.message}
                {SAID[p.field] && <> <a href={`#field-${p.field}`} className="inline-flex min-h-11 items-center text-foreground underline md:min-h-0">Go to {SAID[p.field]}</a></>}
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
    </SeenBeside>
  );
}
