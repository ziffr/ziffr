// Developer, Design: the Playground (spec 0024; GLOSSARY: Developer tools, Playground, View Design): paste or upload a View Design and see it
// drawn at once, with Sample Data or with Metrics the person sees. The page sends the visible Metrics without series;
// a Metric picked for a Slot fetches its own series through the core, so nothing arrives the person may not see.
import { redirect } from "next/navigation";
import { currentActor } from "@/lib/viewer";
import { isDemo } from "@/lib/auth";
import { getCanvasData } from "@/lib/access";
import { assertRecipesAllowed } from "@ziffr/core/analyses-save";
import { Forbidden } from "@ziffr/core/actor";
import { DeveloperHeader } from "../header";
import { ViewDesignGuideLink } from "@/components/view-design-guide-link";
import { PlaygroundScreen } from "./screen";
import { DesktopOnly } from "@/components/desktop-only";

export default async function PlaygroundPage({ searchParams }: { searchParams?: Promise<{ question?: string }> }) {
  const actor = await currentActor();
  // A Guest sees only what is shared with them: the menus offer them no Workspace pages, so the page refuses them too.
  if (actor.role === "guest") redirect("/metrics");
  const [data, demo] = await Promise.all([getCanvasData(actor.personId, []), isDemo()]);
  const manages = !demo && (actor.role === "owner" || actor.role === "admin");
  // Writing a question for Analyze only where the plan includes own questions; otherwise the plain Playground.
  const question = (await searchParams)?.question === "1" && (await assertRecipesAllowed(actor).then(() => true, (e) => { if (e instanceof Forbidden) return false; throw e; }));
  return (
    <>
      <DeveloperHeader at="design"><ViewDesignGuideLink /></DeveloperHeader>
      {question ? (
        <section aria-labelledby="pg-what" className="mb-6 max-w-prose space-y-2 text-sm">
          <h2 id="pg-what" className="text-[length:var(--text-lg)]">Write your own question</h2>
          <p>Write your question and one line about it. The file below says how it is worked out: it starts with a moving average. Choose another Analysis Recipe in “Start from”, or change the file, and watch the drawing follow.</p>
          <p className="text-muted-foreground">Nothing is saved until {manages ? "you choose “Add to the Workspace”" : "an Owner or Admin adds the file to the Workspace"}. The question is then on Analyze.</p>
        </section>
      ) : (
      <section aria-labelledby="pg-what" className="mb-6 max-w-prose space-y-2 text-sm">
        <h2 id="pg-what" className="text-[length:var(--text-lg)]">The Playground</h2>
        <p>Try out a View Design here: the small file that says how a widget draws your numbers. Start from a built-in one or upload your own, change the file, and watch the drawing follow, with made-up Sample Data or your own Metrics. Every mistake is named with its line.</p>
        <p className="text-muted-foreground">Trying changes nothing for anyone: nothing is saved. When you like the result, download the file{manages ? ", or choose “Add to the Workspace” so that everyone here can use it" : ". An Owner or Admin can add it to the Workspace, so that everyone there can use it"}.</p>
      </section>
      )}
      <DesktopOnly path="/developer-tools/design" />
      <PlaygroundScreen key={question ? "question" : "design"} data={data} manages={manages} question={question} />
    </>
  );
}
