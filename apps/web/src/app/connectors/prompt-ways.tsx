"use client";
// Where a Prompt goes (GLOSSARY: Prompt, Delivery Preference): the first way, and up to two more it goes by at the same
// time. The first answer on any of them counts; reminders go by the first way only. Used on Who gets what, where and on a
// person's own channels page; the core checks who may set which list.
import { CHOOSABLE_CONNECTOR_IDS, CONNECTORS, type ConnectorId } from "@ziffr/core/connectors/index";
import { MAX_PROMPT_WAYS, PROMPT_WAYS } from "@ziffr/core/prompt-route";
import { WHATSAPP_COST_NOTICE } from "@ziffr/core/whatsapp-cost-notice";
import { NativeSelect } from "@/components/ui/native-select";


/** The ways chosen for Prompts in order, with a select for each; `list` is empty when the person leaves it to the team.
 * `onChange` gets the whole new list, or null to go back to the team default. */
export function PromptWays({ list, teamDefault, inheritFrom = "Team default", team, offerTeams, offerWhatsApp, only, disabled, label, onChange }: { /** On a person's own page: just the channels connected for them. */ only?: ConnectorId[]; list: ConnectorId[]; teamDefault: ConnectorId[]; /** What the empty choice follows, in words ("My usual choice" where it follows the person's account-wide choice). */ inheritFrom?: string; team?: boolean; offerTeams: boolean; /** WhatsApp is connected here (and linked, for a person): only then is it a choice. */ offerWhatsApp: boolean; disabled: boolean; label: string; onChange: (next: ConnectorId[] | null) => void }) {
  const shown = list.length ? list : [];
  // Teams is offered only where the server offers it (spec 0076); a way already chosen is always shown.
  const offered = (c: ConnectorId) => shown.includes(c) || (only ? only.includes(c) : (c !== "teams" || offerTeams) && (c !== "whatsapp" || offerWhatsApp));
  const extra = (slot: number) => PROMPT_WAYS.filter((w) => offered(w) && !shown.some((c, i) => c === w && i !== slot));
  return (
    <div className="space-y-1">
      <NativeSelect className="w-full" aria-label={`${label}: first way`} disabled={disabled} value={shown[0] ?? ""} onChange={(e) => onChange(e.target.value ? [e.target.value as ConnectorId, ...shown.slice(1).filter((c) => c !== e.target.value)] : null)}>
        {!team && <option value="">{teamDefault.length ? `${inheritFrom} (${teamDefault.map((c) => CONNECTORS[c].label).join(", ")})` : "Default: every way you’ve connected"}</option>}
        {CHOOSABLE_CONNECTOR_IDS.filter(offered).map((c) => <option key={c} value={c}>{CONNECTORS[c].label}</option>)}
      </NativeSelect>
      {shown.length > 0 && Array.from({ length: Math.min(shown.length + 1, MAX_PROMPT_WAYS) - 1 }, (_, i) => i + 1).map((slot) => (
        <NativeSelect className="w-full" key={slot} aria-label={`${label}: also by (${slot})`} disabled={disabled} value={shown[slot] ?? ""} onChange={(e) => onChange(e.target.value ? [...shown.slice(0, slot), e.target.value as ConnectorId, ...shown.slice(slot + 1)] : shown.slice(0, slot))}>
          <option value="">{slot === 1 ? "Nowhere else" : "No other way"}</option>
          {extra(slot).map((c) => <option key={c} value={c}>Also by {CONNECTORS[c].label}</option>)}
        </NativeSelect>
      ))}
      {(offerWhatsApp || shown.includes("whatsapp")) && <p className="text-xs text-muted-foreground">{WHATSAPP_COST_NOTICE} It is used only where you choose it, never instead of another way.</p>}
    </div>
  );
}
