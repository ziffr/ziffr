// "Connect your Google Sheet" and "Connect your Excel workbook" (spec 0145; GLOSSARY: Starter Kit, Metric, Feed): a
// spreadsheet's numbers on one page. Only an Owner or Admin; never in the demo. The browser gets number names, the cell
// addresses saved before, the room as counts and, for Google, the script; no value and no key until asked for.
import { notFound, redirect } from "next/navigation";
import { sheetConnectState, type SheetTool } from "@ziffr/core/sheet-connect";
import { trialEnded } from "@ziffr/core/trials";
import { PageHeader } from "@/components/page-header";
import { AskAnOwner } from "@/app/use-pack/ask-owner";
import { isDemo } from "@/lib/auth";
import { currentActor } from "@/lib/viewer";
import { ConnectSheet } from "./connect";

const HEAD: Record<SheetTool, { title: string; sub: string }> = {
  google: { title: "Connect your Google Sheet", sub: "Two steps. After that your numbers arrive every day by themselves." },
  excel: { title: "Connect your Excel workbook", sub: "Two steps. Excel cannot send by itself, so n8n reads your workbook every day." },
};

/** The page for one of the two spreadsheets; `install` is the Starter Kit it was opened from. */
export async function SheetPage({ tool, install }: { tool: SheetTool; install: string | undefined }) {
  if (await isDemo()) notFound();
  const actor = await currentActor();
  if (await trialEnded(actor.workspaceId)) redirect("/");
  if (actor.role !== "owner" && actor.role !== "admin") return <AskAnOwner />;
  const asked = /^[1-9]\d{0,14}$/.test(install ?? "") ? Number(install) : null;
  // A Starter Kit of another Workspace, or one removed since, shows the page without it.
  const state = await sheetConnectState(actor, tool, asked).catch(async (e) => {
    if (asked === null) throw e;
    return sheetConnectState(actor, tool);
  });
  return (
    <>
      <PageHeader title={HEAD[tool].title} keepOnPhone sub={HEAD[tool].sub} />
      <ConnectSheet key={actor.workspaceId} tool={tool} workspaceId={actor.workspaceId} state={state} />
    </>
  );
}
