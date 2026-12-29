// "Connect your Google Sheet" and "Connect your Excel workbook" (spec 0145; GLOSSARY: Metric, Feed): the download of a
// workflow that sends the file's tab "Ziffr". Only an Owner or Admin; never in the demo. The browser gets the names of
// Metrics the person may change and, once numbers arrived, the newest of each; no key until asked for.
import { notFound, redirect } from "next/navigation";
import { sheetConnectState, type SheetTool } from "@ziffr/core/sheet-connect";
import { trialEnded } from "@ziffr/core/trials";
import { PageHeader } from "@/components/page-header";
import { AskAnOwner } from "@/app/use-pack/ask-owner";
import { isDemo } from "@/lib/auth";
import { AUTOMATION_URL } from "@/lib/automation";
import { currentActor } from "@/lib/viewer";
import { ConnectSheet } from "./connect";

const HEAD: Record<SheetTool, { title: string; sub: string }> = {
  google: { title: "Connect your Google Sheet", sub: "Paste your sheet’s link, download one file, bring it into n8n. After that the numbers arrive every day by themselves." },
  excel: { title: "Connect your Excel workbook", sub: "Paste your workbook’s link, download one file, bring it into n8n. After that the numbers arrive every day by themselves." },
};

/** The page for one of the two spreadsheets. */
export async function SheetPage({ tool }: { tool: SheetTool }) {
  if (await isDemo()) notFound();
  const actor = await currentActor();
  if (await trialEnded(actor.workspaceId)) redirect("/");
  if (actor.role !== "owner" && actor.role !== "admin") return <AskAnOwner />;
  const state = await sheetConnectState(actor, tool);
  return (
    <>
      <PageHeader title={HEAD[tool].title} keepOnPhone sub={HEAD[tool].sub} />
      <ConnectSheet key={actor.workspaceId} tool={tool} workspaceId={actor.workspaceId} state={state} automationUrl={AUTOMATION_URL} />
    </>
  );
}
