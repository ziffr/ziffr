// Connections → Going out → Scheduled Exports → new (GLOSSARY: Scheduled Export; spec 0132, ticket #3520).
import { exportChoices } from "@ziffr/core/export-choices";
import { SubPage } from "../../../rows";
import { ExportForm } from "../export-form";
import { exportsGate, note } from "../gate";

export default async function NewScheduledExportPage() {
  const gate = await exportsGate();
  if (gate.refused) return gate.refused;
  if (gate.rules.why) return note(gate.rules.why, "exports");
  return (
    <SubPage tab="exports">
      <ExportForm choices={await exportChoices(gate.actor)} />
    </SubPage>
  );
}
