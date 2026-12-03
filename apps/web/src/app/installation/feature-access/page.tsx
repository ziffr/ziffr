// Feature access (spec 0081; GLOSSARY: Feature Access, Size, Installation Admin): which features that are not in every Size
// this Installation has, and where each key's value comes from: every feature on (no Ziffr Cloud), or what Ziffr Cloud
// pushed for each Size and for single accounts. Installation Admins only; names of accounts are the ones the Users page shows.
import { featureAccessOverview } from "@ziffr/core/feature-access";
import { panelPageActor } from "@/lib/installation";
import { PanelShell } from "../panel-nav";
import { SettingsBody } from "../settings-body";

const show = (v: boolean | number) => (typeof v === "boolean" ? (v ? "On" : "Off") : v.toLocaleString("en-US"));

export default async function FeatureAccessPage() {
  const actor = await panelPageActor("/installation/feature-access");
  const rows = await featureAccessOverview(actor);
  return (
    <PanelShell current="feature-access" title="Feature access" sub="Which features that are not in every Size this Ziffr offers, and where each one's value comes from. Only Installation Admins see this page.">
      <ul className="max-w-2xl space-y-4 text-sm">
        {rows.map((r) => (
          <li key={r.key} className="space-y-2 rounded-[var(--radius-card)] border border-border p-3">
            <p className="break-words font-medium"><code>{r.key}</code></p>
            <p className="text-muted-foreground">{r.description}</p>
            <p>{r.source === "installation" ? "Source: this Installation. It has no Ziffr Cloud, so the feature is on for every account." : "Source: Ziffr Cloud."}</p>
            {r.source === "cloud" && (
              <>
                <p>{r.sizes.length ? <>By Size: {r.sizes.map((s) => `${s.size} ${show(s.value)}`).join(", ")}.</> : "No Size has it: it is off unless an account has an override."}</p>
                {r.overrides.length > 0 && (
                  <ul className="space-y-1">
                    {r.overrides.map((o, i) => (
                      <li key={i} className="break-words">{o.person}: {show(o.value)} ({o.reason}){o.endsAt ? `, until ${o.endsAt.slice(0, 10)}` : ""}{o.ended ? ", ended" : ""}</li>
                    ))}
                  </ul>
                )}
              </>
            )}
          </li>
        ))}
      </ul>
      <div className="mt-12">
        <SettingsBody actor={actor} ids={["slides", "marketplace", "bots", "demo", "feedback"]} />
      </div>
    </PanelShell>
  );
}
