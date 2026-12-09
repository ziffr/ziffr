// Usage (spec 0084 ticket B1; GLOSSARY: Installation Settings, Installation Admin): the sections of the old Settings page
// that belong together, on a page of their own. Not found for everyone but an Installation Admin; the core checks again.
import { panelPageActor } from "@/lib/installation";
import { panelPath } from "@/lib/panel-routes";
import { PanelShell } from "../panel-nav";
import { SettingsBody } from "../settings-body";
import { Suspense } from "react";
import { TipsResultsSection, TipsResultsSkeleton } from "../tips-results";
import { tipsResults } from "@ziffr/core/tips-results";

/** The Tips section on its own, so the counts above show at once; a failed read says so here and leaves the page whole. */
async function TipsSection({ actor }: { actor: Awaited<ReturnType<typeof panelPageActor>> }) {
  try {
    return <TipsResultsSection results={await tipsResults(actor)} />;
  } catch (e) {
    console.error("Tips figures could not be read", e);
    return <section className="space-y-2"><h3 className="text-sm font-medium">Tips</h3><p className="text-sm text-muted-foreground">Tips figures are not available.</p></section>;
  }
}

export default async function Page() {
  const actor = await panelPageActor(panelPath("usage"));
  return (
    <PanelShell current="usage" title="Usage" sub="What this Installation is used for, as daily counts and never anything a Workspace holds. Only Installation Admins see this page.">
      <SettingsBody actor={actor} ids={["usage"]} />
      <Suspense fallback={<TipsResultsSkeleton />}><TipsSection actor={actor} /></Suspense>
    </PanelShell>
  );
}
