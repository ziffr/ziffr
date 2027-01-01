// The Analyze page (GLOSSARY: Analyze; spec 0153). Everything it sends to the browser is what this person may see: the core and
// getCanvasData decide, and a link's ids or slug are looked up among those only.
import { currentActor } from "@/lib/viewer";
import { canvasState } from "@ziffr/core/dashboards";
import { getCanvasData } from "@/lib/access";
import { isDemo } from "@/lib/auth";
import { Suspense } from "react";
import Link from "next/link";
import { lockedAnalyses, planHelpFor } from "@ziffr/core/analyses-locked";
import { EVERYDAY_ANALYSES, PAID_ANALYSES } from "@ziffr/core/analyses-list";
import { offeredCanvasView } from "@ziffr/core/offered-canvas";
import { headsUpOnCanvas } from "@ziffr/core/heads-up-canvas";
import { earlierAnswers } from "@ziffr/core/earlier-answers";
import { assertRecipesAllowed } from "@ziffr/core/analyses-save";
import { listViewDesigns } from "@ziffr/core/view-designs";
import { myDeveloperTools } from "@ziffr/core/profile";
import { Forbidden } from "@ziffr/core/actor";
import { HeadsUpsSection } from "./heads-ups";
import { OfferedStrip } from "./offered-strip";
import { OneQuestion, type Pickable } from "./one-question";
import { recentOf } from "./words";

export default async function AnalyzePage({ searchParams }: { searchParams: Promise<{ add?: string; metric?: string; headsup?: string; panel?: string; own?: string }> }) {
  const actor = await currentActor();
  const sp = await searchParams;
  const demo = await isDemo();
  const [canvas, offered, earlier, tools, designs, locked] = await Promise.all([
    canvasState(actor),
    // Empty while Offers are off and for anyone but a person for themselves (the core decides).
    demo ? null : offeredCanvasView(actor),
    demo ? [] : earlierAnswers(actor),
    actor.role === "guest" ? false : myDeveloperTools(actor),
    // The Workspace's own questions, only where the plan includes them: nothing locked is ever listed here.
    assertRecipesAllowed(actor).then(() => listViewDesigns(actor), (e) => { if (e instanceof Forbidden) return null; throw e; }),
    lockedAnalyses(actor),
  ]);
  // What Ziffr found goes on top, the note on Heads-ups and Offered Metrics quietly below; Heads-ups are in every plan.
  const found = (
    <Suspense fallback={null}>
      <HeadsUpsSection actor={actor} demo={demo} place="found" />
    </Suspense>
  );
  const quiet = (
    <>
      <Suspense fallback={null}>
        <HeadsUpsSection actor={actor} demo={demo} place="quiet" />
      </Suspense>
      {offered && <OfferedStrip view={offered} />}
    </>
  );
  // A plan with no analysis at all: one sentence and one way on, never a list of questions that all refuse. Heads-ups stay (spec 0116).
  if (locked.size === EVERYDAY_ANALYSES.length + PAID_ANALYSES.length) {
    return (
      <div className="layout-reading space-y-5">
        {found}
        <h1 className="text-2xl font-semibold text-balance">Analyze</h1>
        <p className="text-muted-foreground">Questions about your Metrics come with the Team and Business plans.{planHelpFor(actor) === "ask" && " Ask an Owner of this Workspace about the plan."}</p>
        {planHelpFor(actor) === "link" && <Link href="/settings/plan?view=plans" className="inline-flex min-h-11 items-center underline">Compare plans</Link>}
        {quiet}
      </div>
    );
  }
  const data = await getCanvasData(actor.personId, canvas.ids);
  const own: Pickable[] = data.metrics.filter((m) => !m.archived_at).map((m) => ({ id: m.id, name: m.name, slug: m.slug }));
  const numbers: Pickable[] = [...own, ...(offered?.onCanvas ?? []).flatMap((m) => (m.state === "available" && !own.some((o) => o.id === m.id) ? [{ id: m.id, name: m.name, slug: null, from: m.source }] : []))];
  // `?add=<id>`, `?metric=<slug>` and `?headsup=<key>` choose what is picked. A hidden, unknown or archived one picks nothing, so the
  // page never says whether a Metric exists.
  const adding = sp.add && /^\d{1,12}$/.test(sp.add) ? Number(sp.add) : null;
  const slug = typeof sp.metric === "string" && /^[a-z0-9][a-z0-9-]{0,80}$/.test(sp.metric) ? sp.metric : null;
  const heads = sp.headsup ? await headsUpOnCanvas(actor, sp.headsup) : null;
  const wanted = heads?.ids ?? [adding ?? own.find((m) => m.slug === slug)?.id ?? null];
  const start = wanted.filter((id): id is number => numbers.some((n) => n.id === id)).slice(0, 12);
  // Only ids of Metrics listed above: the canvas may still name one the person has lost.
  const recent = recentOf(earlier, canvas.ids, numbers);
  return (
    <OneQuestion
      // A link followed while the page is open starts afresh.
      key={start.join(",")}
      numbers={numbers}
      start={start}
      openMore={sp.panel === "methods"}
      own={sp.own && /^\d{1,12}$/.test(sp.own) ? Number(sp.own) : null}
      recent={recent}
      earlier={earlier}
      recipes={(designs ?? []).filter((d) => d.body.analysis)}
      developer={tools}
      writes={designs !== null && (actor.role === "owner" || actor.role === "admin")}
      full={locked.size === 0}
      writing={{ style: data.numberStyle, yearStart: data.yearStart }}
      found={found}
      quiet={quiet}
    />
  );
}
