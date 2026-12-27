"use client";
// Find a Pack while the Marketplace connection is on (specs 0030, 0059 and 0072, GLOSSARY: Marketplace, Pack, Pack
// Audience, Business Function, Workspace Profile): search while typing, filters by the Pack Audience and one tag; without
// either, up to three cards (the Packs suggested for this Workspace, else a few good first ones) and then every other
// Pack as a row, From Ziffr and Community; with either, rows only. A card or row (marketplace-card.tsx) opens the Pack's
// page (marketplace-pack.tsx) before it is added. The first list comes with
// the page from Ziffr's server, so nothing is asked just because the page was shown. Every request goes from that server;
// the browser only names what the person typed or pressed, and Packs and their versions.
import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Search, SlidersHorizontal, X } from "lucide-react";
import { toast } from "sonner";
import { BUSINESS_FUNCTIONS, BUSINESS_FUNCTION_LABELS } from "@ziffr/pack/business-functions";
import type { FoundPacks, MarketplaceListing } from "@ziffr/core/marketplace";
import type { NumberStyle } from "@ziffr/core/number-style";
import { becauseText } from "@ziffr/core/pack-ranking";
import { EMPLOYEE_BANDS, INDUSTRIES, INDUSTRY_LABEL, SEGMENTS, SEGMENT_LABEL } from "@ziffr/core/workspace-profile";
import { installFromTheMarketplace, installSolutionFromTheMarketplace, readFromMarketplace, searchPacks } from "@/app/pack-actions";
import { PHONE_TEXT_LINK } from "@/app/setup/phone";
import { fromPath, marketplaceSetUpPath, setsUp } from "@/app/use-pack/paths";
import { useSlideOver } from "@/components/slide-over-host";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Refused, shown, unwrap } from "@/lib/action-error";
import { cn } from "@/lib/utils";
import { useAfterInstall } from "./after-install";
import { byFit, isPlain, namedFor, NO_CHOICE, type Choice, type Filter } from "./find-filter";
import { cardTiles, drawingName, MarketplacePackCard, MarketplacePackRow, useCardDrawings } from "./marketplace-card";
import { useOpenMarketplacePack } from "./marketplace-pack";
import { PartnerContact, PartnerPrice } from "./partner-offer";
import type { ShownTerms } from "@ziffr/core/kit-lock";
import { SolutionDialog } from "./solution-dialog";
import type { SolutionPreview } from "@ziffr/core/solutions";

/** The pause after the last letter typed before the Marketplace is asked. */
export const TYPING_PAUSE_MS = 350;

const CHIP = "h-11 rounded-full px-4 sm:h-8 sm:px-2.5";
/** A chip among "More filters", whose long names break onto a second line rather than widen the page. */
const LONG_CHIP = "h-auto min-h-11 max-w-full shrink rounded-full px-4 py-1.5 whitespace-normal sm:h-auto sm:min-h-8 sm:px-2.5";

const MORE: { key: Exclude<Filter, "function">; legend: string; options: readonly string[]; label: (v: string) => string }[] = [
  { key: "industry", legend: "Industry", options: INDUSTRIES, label: (v) => INDUSTRY_LABEL[v as keyof typeof INDUSTRY_LABEL] },
  { key: "size", legend: "Company size", options: EMPLOYEE_BANDS, label: (v) => `${v.replace("-", " to ")} people` },
  { key: "customer", legend: "Kind of customer", options: SEGMENTS, label: (v) => SEGMENT_LABEL[v as keyof typeof SEGMENT_LABEL] },
];

/** What came back for one choice: the Marketplace's answer, or why Ziffr could not ask. */
type Answer = { choice: Choice; found: FoundPacks } | { choice: Choice; problem: string };

const asked = (c: Choice) => JSON.stringify(Object.values({ ...c, q: c.q.trim() }));
const counted = (n: number) => `${n} ${n === 1 ? "Starter Kit" : "Starter Kits"}`;
const fromZiffr = (l: MarketplaceListing) => l.id.startsWith("ziffr/");
/** The cards where nothing is suggested, of those listed and not installed. */
const START_WITH = ["ziffr/sales-forecast", "ziffr/board-meeting", "ziffr/finance"];
/** Packs about Ziffr itself, which few look for: they end their list. */
const LAST = ["ziffr/workspace-usage", "ziffr/ziffr-operations"];
const lastOnes = (packs: MarketplaceListing[]) => [...packs].sort((a, b) => Number(LAST.includes(a.id)) - Number(LAST.includes(b.id)));

function NotReachable({ pending, onCheck }: { pending: boolean; onCheck: () => void }) {
  return (
    <div role="status" className="stock flex flex-col items-center gap-3 rounded-[var(--radius-card)] px-4 py-10 text-center">
      <p className="max-w-[46ch] text-sm"><strong className="block text-base font-medium">The Marketplace is not reachable at the moment.</strong> Please check back later.</p>
      <Button type="button" variant="outline" className="h-11 w-full sm:h-9 sm:w-auto" disabled={pending} onClick={onCheck}>Check again</Button>
    </div>
  );
}

function Heading({ id, title, children }: { id: string; title: string; children?: React.ReactNode }) {
  return (
    <div className="mb-3 flex flex-wrap items-baseline gap-x-3">
      <h2 id={id} className="text-base font-medium">{title}</h2>
      {children && <p className="text-sm text-muted-foreground">{children}</p>}
    </div>
  );
}

/** Find a Pack. `first` is the Marketplace's newest list as the page loaded it; `installed` the ids of the Workspace's
 * Packs. */
export function FindPacks({ first, installed, viewer, numberStyle }: { first: FoundPacks; installed: string[]; viewer: string; numberStyle: NumberStyle }) {
  const router = useRouter();
  const added = useAfterInstall();
  const panel = useSlideOver();
  const openPack = useOpenMarketplacePack();
  // A Starter Kit of several Workspaces is chosen for in its own dialog.
  const [solution, setSolution] = useState<{ listing: MarketplaceListing; preview: SolutionPreview; partner?: string; terms?: ShownTerms } | null>(null);
  const [share, setShare] = useState(false);
  const [okTerms, setOkTerms] = useState(false);
  const [opening, startOpening] = useTransition();
  const [checking, startChecking] = useTransition();
  const [choice, setChoice] = useState<Choice>(NO_CHOICE);
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [more, setMore] = useState(false);
  // The number of the last question: an answer to an earlier one is dropped.
  const last = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  // Asked from what the person does, never from an effect and never inside a transition (spec 0072, "A fault seen
  // today"). Uses only refs and setters, so a Pack's page opened earlier may call it.
  const ask = (next: Choice, pause = 0) => {
    setChoice(next);
    clearTimeout(timer.current);
    const n = ++last.current;
    if (isPlain(next)) return setAnswer(null);
    timer.current = setTimeout(async () => {
      let got: Answer;
      try {
        const { q, ...filters } = next;
        got = { choice: next, found: unwrap(await searchPacks(q, filters)) };
      } catch (e) {
        got = { choice: next, problem: shown(e) };
      }
      if (n === last.current) setAnswer(got);
    }, pause);
  };

  const filtering = !isPlain(choice);
  const waiting = filtering && (!answer || asked(answer.choice) !== asked(choice));
  const newest = first.reachable ? first.packs : [];
  const every = first.reachable && !first.full;
  // While the next answer is on its way, the last one stays, shown as it was asked.
  const result = filtering && answer && "found" in answer && answer.found.reachable ? { ...byFit(answer.found.packs, answer.choice), full: answer.found.full } : null;
  const suggested = first.reachable ? first.suggested.flatMap((s) => {
    const pack = newest.find((l) => l.id === s.id);
    return pack ? [{ pack, because: becauseText(s.because) }] : [];
  }).slice(0, 3) : [];
  const start: { pack: MarketplaceListing; because?: string }[] = suggested.length ? [] : START_WITH.flatMap((id) => {
    const pack = installed.includes(id) ? undefined : newest.find((l) => l.id === id);
    return pack ? [{ pack }] : [];
  });
  const cards = suggested.length ? suggested : start;
  const rest = lastOnes(newest.filter((l) => !cards.some((c) => c.pack.id === l.id)));
  const parts = rest.some((l) => !fromZiffr(l))
    ? [{ id: "from-ziffr", title: "From Ziffr", packs: rest.filter(fromZiffr) }, { id: "community", title: "Community", packs: rest.filter((l) => !fromZiffr(l)) }].filter((p) => p.packs.length)
    : [{ id: "all", title: null, packs: rest }];
  // Only the cards have a picture, so only their files are asked for.
  const drawings = useCardDrawings(filtering ? [] : cards.map((c) => c.pack));
  const tiles = cardTiles(cards.map((c) => drawings[drawingName(c.pack)]));

  if (!first.reachable) return <NotReachable pending={checking} onCheck={() => startChecking(() => router.refresh())} />;

  // From the server, for Ziffr's own Packs only; a search brings those of what it found.
  const lines: Record<string, string> = { ...first.lines, ...(answer && "found" in answer && answer.found.reachable ? answer.found.lines : undefined) };

  const open = (l: MarketplaceListing) => startOpening(async () => {
    try {
      const res = unwrap(await readFromMarketplace(l.id, l.version));
      if (!res.ok) throw new Refused(`The Marketplace's file is not a Starter Kit Ziffr can install: ${res.problems[0]?.message ?? ""}`);
      if (res.solution) { setShare(false); setOkTerms(false); setSolution({ listing: l, preview: res.solution, partner: res.partner, terms: res.terms }); return; }
      const { preview } = res;
      openPack({
        partner: res.partner, terms: res.terms, preview, listing: l, installed: installed.includes(l.id), viewer, numberStyle,
        // One tag at a time, and nothing else with it, so that every Pack with the tag shows.
        onTag: (tag) => { panel.close(); ask({ ...NO_CHOICE, tag }); },
        install: async ({ assistantTexts, shareContact, terms }) => {
          // A Pack that sets something up is installed by the guided set-up, at "Set it up", which is where the person
          // confirms what it asks. The whole page is loaded, with nothing of this one left open. The preview has been
          // seen here, so the flow opens at its first question and "Use this pack" is pressed only once.
          if (setsUp(preview.items.map((i) => i.kind))) return window.location.assign(fromPath(marketplaceSetUpPath(l.id, l.version), "preview"));
          added(unwrap(await installFromTheMarketplace(l.id, l.version, { assistantTexts, shareContact, terms })), preview);
        },
      });
    } catch (e) { toast.error("Not done", { description: shown(e) }); }
  });
  const rows = (packs: MarketplaceListing[], labelledBy: string) => (
    // The rows follow the room they have, which beside two menus is far less than the screen's width.
    <div className="@container">
      <ul aria-labelledby={labelledBy} className="stock divide-y divide-[var(--border)] overflow-hidden rounded-[var(--radius-card)]">
        {packs.map((l) => <MarketplacePackRow key={l.id} listing={l} line={lines[l.id]} installed={installed.includes(l.id)} pending={opening} onOpen={() => open(l)} />)}
      </ul>
    </div>
  );
  const profile = <Link href="/settings/workspace" className={PHONE_TEXT_LINK}>Workspace Profile</Link>;
  const clear = () => ask(NO_CHOICE);
  const pick = (patch: Partial<Choice>) => ask({ ...choice, ...patch });
  // Counts, and leaving out what no Pack names, are only true while the newest list holds every Pack.
  const offered = (filter: Filter, values: readonly string[]) => values.filter((v) => !every || choice[filter] === v || newest.some((l) => namedFor(l, filter).includes(v)));
  const count = (fn: string) => byFit(newest, { ...choice, q: "", function: fn }).matches.length;
  const inMore = MORE.filter((m) => choice[m.key]).length;
  const total = result ? result.matches.length + result.open.length : 0;
  const firstFifty = <p className="text-sm text-muted-foreground">Showing the first 50 Starter Kits the Marketplace found. Narrow the search or choose a filter to see others.</p>;

  return (
    <div className="space-y-6 sm:space-y-8">
      <div className="space-y-2">
        <form role="search" className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); ask(choice); }}>
          <div className="relative min-w-0 flex-1 basis-40 sm:max-w-md">
            <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input type="search" aria-label="Search Starter Kits" placeholder="Search Starter Kits" value={choice.q} maxLength={100} onChange={(e) => ask({ ...choice, q: e.target.value }, TYPING_PAUSE_MS)} className="h-11 pl-9 md:h-9" />
          </div>
          <Button type="button" variant="outline" className="h-11 sm:h-9" aria-expanded={more} aria-controls="more-filters" onClick={() => setMore((v) => !v)}>
            <SlidersHorizontal aria-hidden /> <span className={cn("sm:hidden", filtering && "max-[359px]:sr-only")}>Filters</span><span className="max-sm:hidden">More filters</span>{inMore ? ` (${inMore})` : ""}
          </Button>
          {filtering && <Button type="button" variant="ghost" className="h-11 min-w-11 sm:h-9" onClick={clear}><X aria-hidden /> <span className="max-sm:sr-only">Clear</span></Button>}
        </form>
        {/* On a phone one row that is swiped, so the Packs start high up; the page itself never scrolls sideways. */}
        <div role="group" aria-label="Business Function" className="-m-1 flex gap-2 overflow-x-auto p-1 sm:flex-wrap sm:gap-1.5">
          <Button type="button" variant={choice.function ? "outline" : "default"} aria-pressed={!choice.function} className={cn(CHIP, "shrink-0")} onClick={() => pick({ function: "" })}>All</Button>
          {offered("function", BUSINESS_FUNCTIONS).map((f) => (
            <Button key={f} type="button" variant={choice.function === f ? "default" : "outline"} aria-pressed={choice.function === f} className={cn(CHIP, "shrink-0")} onClick={() => pick({ function: choice.function === f ? "" : f })}>
              {BUSINESS_FUNCTION_LABELS[f as keyof typeof BUSINESS_FUNCTION_LABELS]}
              {/* The words are matched by the Marketplace, so no count is claimed while some are typed. */}
              {every && !choice.q.trim() && <> <span className="fig opacity-70">{count(f)}</span></>}
            </Button>
          ))}
        </div>
        {more && (
          <div id="more-filters" className="stock grid gap-4 rounded-[var(--radius-card)] p-4 lg:grid-cols-[2fr_1fr_1fr]">
            {MORE.map((m) => (
              <fieldset key={m.key} className="min-w-0">
                <legend className="mb-2 text-sm font-medium">{m.legend}</legend>
                <div className="flex flex-wrap gap-2">
                  {offered(m.key, m.options).map((v) => (
                    <Button key={v} type="button" variant={choice[m.key] === v ? "default" : "outline"} aria-pressed={choice[m.key] === v} className={LONG_CHIP} onClick={() => pick({ [m.key]: choice[m.key] === v ? "" : v })}>{m.label(v)}</Button>
                  ))}
                </div>
              </fieldset>
            ))}
          </div>
        )}
        {choice.tag && (
          <p className="flex flex-wrap items-center gap-2 text-sm">
            <span className="text-muted-foreground">Tag</span>
            <Button type="button" variant="secondary" className={cn(CHIP, "h-auto min-h-11 max-w-full whitespace-normal [overflow-wrap:anywhere] sm:h-auto sm:min-h-8")} onClick={() => pick({ tag: "" })}>{choice.tag} <X aria-hidden /><span className="sr-only">: remove this filter</span></Button>
          </p>
        )}
        <p role="status" className="sr-only">{result && !waiting ? `${counted(total)} shown` : ""}</p>
      </div>

      {!filtering ? (
        <>
          {!newest.length && <p role="status" className="text-sm text-muted-foreground">The Marketplace lists no free Starter Kit yet.</p>}
          {cards.length > 0 && (
            <section aria-labelledby="first-packs">
              <Heading id="first-packs" title={suggested.length ? "Suggested for you" : "Good to start with"}>
                {suggested.length ? <>From your {profile}.</> : <>Suggestions come from your {profile}.</>}
              </Heading>
              <div className="@container">
                <ul aria-labelledby="first-packs" className="grid gap-4 @md:grid-cols-2 @2xl:grid-cols-3">
                  {cards.map(({ pack: l, because }, i) => (
                    <MarketplacePackCard key={l.id} listing={l} because={because} drawing={drawings[drawingName(l)]} tile={tiles[i]} installed={installed.includes(l.id)} pending={opening} onOpen={() => open(l)} viewer={viewer} numberStyle={numberStyle} />
                  ))}
                </ul>
              </div>
            </section>
          )}
          {rest.length > 0 && (
            <section aria-labelledby="more-packs" className="space-y-4">
              <Heading id="more-packs" title={cards.length ? "More Starter Kits" : "All Starter Kits"}>
                {!cards.length && <>Suggestions come from your {profile}.</>}
              </Heading>
              {parts.map((part) => part.title === null ? <div key={part.id}>{rows(part.packs, "more-packs")}</div> : (
                <div key={part.id} className="space-y-3">
                  <h3 id={`marketplace-${part.id}`} className="text-sm font-medium">{part.title} <span className="fig text-muted-foreground">{part.packs.length}</span></h3>
                  {rows(part.packs, `marketplace-${part.id}`)}
                </div>
              ))}
            </section>
          )}
          {first.full && firstFifty}
        </>
      ) : answer && !waiting && "problem" in answer ? (
        <p role="alert" className="text-sm font-medium">{answer.problem}</p>
      ) : answer && !waiting && "found" in answer && !answer.found.reachable ? (
        <NotReachable pending={false} onCheck={() => { setAnswer(null); ask(choice); }} />
      ) : (
        <>
          {waiting && <p role="status" className="text-sm text-muted-foreground">Asking the Marketplace&hellip;</p>}
          {result && total === 0 && !waiting && (
            <div className="stock flex flex-col items-center gap-3 rounded-[var(--radius-card)] px-4 py-12 text-center">
              <p className="text-base font-medium">No Starter Kit matches</p>
              <p className="max-w-[46ch] text-sm text-muted-foreground">Try another word, or take a filter away.</p>
              <Button type="button" className="h-11 w-full sm:h-9 sm:w-auto" onClick={clear}>Clear</Button>
            </div>
          )}
          {result && result.matches.length > 0 && (
            <section aria-labelledby="matching-packs">
              <Heading id="matching-packs" title={counted(result.matches.length)} />
              {rows(lastOnes(result.matches), "matching-packs")}
            </section>
          )}
          {result && result.open.length > 0 && (
            <section aria-labelledby="open-packs">
              <Heading id="open-packs" title="Not limited to your choice">{result.matches.length === 0 ? "No Starter Kit is made for this choice. These name no limit." : "These name no limit, so they may fit too."}</Heading>
              {rows(lastOnes(result.open), "open-packs")}
            </section>
          )}
          {result?.full && !waiting && firstFifty}
        </>
      )}
      {solution && (
        <SolutionDialog preview={solution.preview} onClose={() => setSolution(null)}
          above={<>
            {solution.terms && <PartnerPrice terms={solution.terms} checked={okTerms} onChange={setOkTerms} />}
            {solution.partner && <PartnerContact partner={solution.partner} checked={share} onChange={setShare} />}
          </>}
          onInstall={async (choices) => {
            const made = unwrap(await installSolutionFromTheMarketplace(solution.listing.id, solution.listing.version, { ...choices, shareContact: share, terms: okTerms ? solution.terms?.mark : undefined }));
            toast.success(`${made.workspaces.length} Workspaces created`, { description: made.workspaces.map((w) => w.name).join(", ") });
            setSolution(null);
            router.refresh();
          }} />
      )}
    </div>
  );
}
