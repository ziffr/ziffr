// Developer, Design: the Playground (spec 0024; GLOSSARY: Developer tools, Playground, View Design): paste or upload a View Design and see it
// drawn at once, with Sample Data or with Metrics the person sees. The page sends the visible Metrics without series;
// a Metric picked for a Slot fetches its own series through the core, so nothing arrives the person may not see.
import { redirect } from "next/navigation";
import { currentActor } from "@/lib/viewer";
import { isDemo } from "@/lib/auth";
import { getCanvasData } from "@/lib/access";
import { DeveloperHeader } from "./header";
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
      <p className="mb-4 text-sm text-muted-foreground">Paste or upload a View Design and see it drawn as you type, with Sample Data or your own Metrics. Every mistake is named with its line.</p>
      <DesktopOnly path="/developer-tools" />
      <PlaygroundScreen data={data} manages={manages} />
    </>
  );
}
