// Paste values (spec 0026; GLOSSARY: Observation, Import): the page a signed-in person pastes cells from a spreadsheet
// on, reached from the Metrics list ("Paste values") and from a Metric's History tab ("Paste history", opened for that
// Metric). Only the Metrics the person submits for are offered; the core reads and checks everything else. An email's
// button names its Workspace (`w`): a member of it is asked to switch first, anyone else is told nothing about it.
import { PageHeader } from "@/components/page-header";
import { currentActor, myWorkspaces } from "@/lib/viewer";
import { pasteMetrics } from "@ziffr/core/paste-values";
import { getNumberStyle } from "@/lib/data";
import { PasteScreen } from "./paste-screen";
import { SwitchFirst } from "./switch-first";

export default async function PasteValuesPage({ searchParams }: { searchParams: Promise<{ metric?: string; w?: string }> }) {
  const [{ metric, w }, actor] = await Promise.all([searchParams, currentActor()]);
  const mine = await myWorkspaces(actor.personId);
  // Only the person's own Workspaces are ever named.
  if (w !== undefined && w !== actor.workspaceId) return <SwitchFirst to={mine.find((x) => x.id === w) ?? null} />;
  const here = mine.find((x) => x.id === actor.workspaceId);
  const [metrics, numberStyle] = await Promise.all([pasteMetrics(actor), getNumberStyle()]);
  // Only a Metric the person submits for is taken from the address; any other slug opens the page without one.
  const opened = metrics.find((m) => m.slug === String(metric ?? "")) ?? null;
  return (
    <>
      <PageHeader
        title={opened ? `Paste history: ${opened.name}` : "Add your numbers"}
        sub="Drop your Excel file, or copy cells and paste them here. Ziffr shows what would change before anything is sent."
      />
      <PasteScreen key={actor.workspaceId} workspace={{ id: actor.workspaceId, name: here?.name ?? null }} metrics={metrics.map((m) => ({ id: m.id, name: m.name }))} metricId={opened?.id ?? null} numberStyle={numberStyle} />
    </>
  );
}
