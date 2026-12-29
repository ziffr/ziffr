// Paste values (spec 0026; GLOSSARY: Observation, Import): the page a signed-in person pastes cells from a spreadsheet
// on, reached from the Metrics list ("Paste values") and from a Metric's History tab ("Paste history", opened for that
// Metric). Only the Metrics the person submits for are offered; the core reads and checks everything else.
import { PageHeader } from "@/components/page-header";
import { currentActor } from "@/lib/viewer";
import { pasteMetrics } from "@ziffr/core/paste-values";
import { getNumberStyle } from "@/lib/data";
import { PasteScreen } from "./paste-screen";

export default async function PasteValuesPage({ searchParams }: { searchParams: Promise<{ metric?: string }> }) {
  const [{ metric }, actor] = await Promise.all([searchParams, currentActor()]);
  const [metrics, numberStyle] = await Promise.all([pasteMetrics(actor), getNumberStyle()]);
  // Only a Metric the person submits for is taken from the address; any other slug opens the page without one.
  const opened = metrics.find((m) => m.slug === String(metric ?? "")) ?? null;
  return (
    <>
      <PageHeader
        title={opened ? `Paste history: ${opened.name}` : "Add your numbers"}
        sub="Drop your Excel file, or copy cells and paste them here. Ziffr shows what would change before anything is sent."
      />
      <PasteScreen metrics={metrics.map((m) => ({ id: m.id, name: m.name }))} metricId={opened?.id ?? null} numberStyle={numberStyle} />
    </>
  );
}
