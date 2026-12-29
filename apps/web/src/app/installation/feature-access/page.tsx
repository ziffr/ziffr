// Feature access (spec 0081; GLOSSARY: Feature Access, plan, Installation Admin): which features that are not in every plan
// this Installation has, and where each key's value comes from: every feature on (no Ziffr Cloud), or what Ziffr Cloud
// pushed for each plan and for single accounts. Installation Admins only; names of accounts are the ones the Users page shows.
import { featureAccessOverview, featureAccessStatus } from "@ziffr/core/feature-access";
import { marketplaceConnectionView } from "@ziffr/core/marketplace-connection";
import { panelPageActor } from "@/lib/installation";
import { PanelShell } from "../panel-nav";
import { SettingsBody } from "../settings-body";

const show = (v: boolean | number) => (typeof v === "boolean" ? (v ? "On" : "Off") : v.toLocaleString("en-US"));

export default async function FeatureAccessPage() {
  const actor = await panelPageActor("/installation/feature-access");
  const [rows, status, market] = await Promise.all([featureAccessOverview(actor), featureAccessStatus(actor), marketplaceConnectionView(actor)]);
  const when = (at: string | null) => (at ? `${at.slice(0, 16).replace("T", " ")} UTC` : "never");
  return (
    <PanelShell current="feature-access" title="Feature access" sub="Which features that are not in every plan this Ziffr offers, and where each one's value comes from. Only Installation Admins see this page.">
      <p className="mb-4 layout-reading text-sm">
        {status.appliedCatalogueVersion === null
          ? `No Catalogue version has been applied here. The free defaults are version ${status.freeCatalogueVersion}.`
          : `Applied Catalogue version: ${status.appliedCatalogueVersion}. The free defaults are version ${status.freeCatalogueVersion}.`}
      </p>
      <ul className="layout-reading space-y-4 text-sm">
        {rows.map((r) => (
          <li key={r.key} className="space-y-2 rounded-[var(--radius-card)] border border-border p-3">
            <p className="break-words font-medium"><code>{r.key}</code></p>
            <p className="text-muted-foreground">{r.description}</p>
            <p>{r.source === "installation" ? `Source: this Installation. It has no Ziffr Cloud, so the feature is on for every account.` : "Source: Ziffr Cloud."}</p>
            {status.grants.some((g) => g.key === r.key) && (
              <p className="text-muted-foreground">
                {status.grants.filter((g) => g.key === r.key).length} value(s) from Ziffr Cloud, Catalogue version {[...new Set(status.grants.filter((g) => g.key === r.key).map((g) => g.catalogue ?? "not given"))].join(", ")}.
              </p>
            )}
            {r.source === "cloud" && (
              <>
                <p>{r.sizes.length ? <>By plan: {r.sizes.map((s) => `${s.size} ${show(s.value)}`).join(", ")}.</> : "No plan has it: it is off unless an account has an override."}</p>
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
        <SettingsBody actor={actor} ids={["slides", "marketplace", "bots", "demo", "tips", "feedback", "exports", "updates"]} />
      </div>
      <section aria-labelledby="marketplace-state" className="mt-8 layout-reading space-y-2 text-sm">
        <h2 id="marketplace-state" className="text-lg font-medium">What the Marketplace connection sends</h2>
        <p>The connection is {market.waiting ? "on, but nothing is sent until set-up is finished. After that, this server sends once a day the random number below and the Ziffr version" : market.on ? "on. Once a day this server sends the random number below and the Ziffr version" : "off. While it is on, this server sends once a day the random number below and the Ziffr version"}, so that servers running Ziffr can be counted.</p>
        <p>Count Number: <code className="break-all">{market.countNumber}</code></p>
        <p className="text-muted-foreground">It is made from the Installation ID and cannot be traced back to it, so it is not linked to a License.</p>
        <p>Last message sent: {when(market.sentAt)}{market.sentText && <code className="mt-1 block break-all">{market.sentText}</code>}</p>
        <p>The Marketplace last answered: {when(market.answeredAt)}</p>
        {market.failedAt && <p>Last failure: {when(market.failedAt)}. {market.failure}</p>}
        {market.problem && <p role="alert" className="text-destructive">{market.problem}</p>}
      </section>
    </PanelShell>
  );
}
