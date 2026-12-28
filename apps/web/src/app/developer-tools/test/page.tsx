// Developer, Test (GLOSSARY: Developer tools): check a Starter Kit file without writing anything, then try it in a new
// Workspace with the ordinary screens.
import { redirect } from "next/navigation";
import { listPackDrafts, mayHavePackDrafts } from "@ziffr/core/pack-drafts";
import { isDemo } from "@/lib/auth";
import { currentActor } from "@/lib/viewer";
import { DeveloperHeader } from "../header";
import { TestScreen } from "./screen";

export default async function DeveloperTestPage({ searchParams }: { searchParams?: Promise<{ draft?: string | string[] }> }) {
  const actor = await currentActor();
  if (actor.role === "guest") redirect("/metrics");
  const demo = await isDemo();
  // Ids, names and versions only: a draft's file is read on the server when it is checked.
  const may = !demo && mayHavePackDrafts(actor);
  const [drafts, query] = await Promise.all([may ? listPackDrafts(actor) : [], searchParams]);
  const picked = typeof query?.draft === "string" ? query.draft : "";
  return (
    <>
      <DeveloperHeader at="test" />
      {demo ? <p className="text-sm text-muted-foreground">The demo checks no files.</p> : (
        <TestScreen drafts={drafts.map((d) => ({ id: d.id, name: d.name ?? "Starter Kit without a name", version: d.version ?? "" }))} picked={picked} draftsOn={may} />
      )}
    </>
  );
}
