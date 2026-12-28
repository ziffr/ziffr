// Developer, Design: the Playground (spec 0024; GLOSSARY: Developer tools, Playground, View Design): paste or upload a View Design and see it
// drawn at once, with Sample Data or with Metrics the person sees. The page sends the visible Metrics without series;
// a Metric picked for a Slot fetches its own series through the core, so nothing arrives the person may not see.
import { redirect } from "next/navigation";
import { currentActor } from "@/lib/viewer";
import { isDemo } from "@/lib/auth";
import { getCanvasData } from "@/lib/access";
import { DeveloperHeader } from "../header";
import { ViewDesignGuideLink } from "@/components/view-design-guide-link";
import { PlaygroundScreen } from "./screen";
import { DesktopOnly } from "@/components/desktop-only";

export default async function PlaygroundPage() {
  const actor = await currentActor();
  // A Guest sees only what is shared with them: the menus offer them no Workspace pages, so the page refuses them too.
  if (actor.role === "guest") redirect("/metrics");
  const [data, demo] = await Promise.all([getCanvasData(actor.personId, []), isDemo()]);
  const manages = !demo && (actor.role === "owner" || actor.role === "admin");
  return (
    <>
      <DeveloperHeader at="design"><ViewDesignGuideLink /></DeveloperHeader>
      <section aria-labelledby="pg-what" className="mb-6 max-w-prose space-y-2 text-sm">
        <h2 id="pg-what" className="text-[length:var(--text-lg)]">The Playground</h2>
        <p>Try out a View Design here: the small file that says how a widget draws your numbers. Start from a built-in one or upload your own, change the file, and watch the drawing follow, with made-up Sample Data or your own Metrics. Every mistake is named with its line.</p>
        <p className="text-muted-foreground">Trying changes nothing for anyone: nothing is saved. When you like the result, download the file{manages ? ", or choose “Add to the Workspace” so that everyone here can use it" : ". An Owner or Admin can add it to the Workspace, so that everyone there can use it"}.</p>
      </section>
      <DesktopOnly path="/developer-tools/design" />
      <PlaygroundScreen data={data} manages={manages} />
    </>
  );
}
