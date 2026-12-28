// Developer, Test (GLOSSARY: Developer tools, Practice Workspace): try a Starter Kit in your own Nordwind Workspace with
// made-up numbers, see what was installed and what is wrong, and remove the copy again.
import { redirect } from "next/navigation";
import { listPackTestCopies } from "@ziffr/core/pack-test";
import { listPackDrafts, mayHavePackDrafts } from "@ziffr/core/pack-drafts";
import { isDemo } from "@/lib/auth";
import { currentActor } from "@/lib/viewer";
import { DeveloperHeader } from "../header";
import { TestScreen } from "./screen";

export default async function DeveloperTestPage({ searchParams }: { searchParams?: Promise<{ draft?: string | string[] }> }) {
  const actor = await currentActor();
  if (actor.role === "guest") redirect("/metrics");
  const demo = await isDemo();
  // Ids, names and versions only: a draft's file is read on the server when it is tested.
  const [drafts, tests, query] = await Promise.all([
    !demo && mayHavePackDrafts(actor) ? listPackDrafts(actor) : [],
    demo ? { workspaceId: null, copies: [] } : listPackTestCopies(actor),
    searchParams,
  ]);
  const picked = typeof query?.draft === "string" ? query.draft : "";
  return (
    <>
      <DeveloperHeader at="test" />
      {demo ? <p className="text-sm text-muted-foreground">The demo tests nothing: a test copy is made in your own Nordwind Workspace.</p> : (
        <TestScreen drafts={drafts.map((d) => ({ id: d.id, name: d.name ?? "Starter Kit without a name", version: d.version ?? "" }))} picked={picked} workspaceId={tests.workspaceId} copies={tests.copies} />
      )}
    </>
  );
}
