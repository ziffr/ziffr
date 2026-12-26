// Who has which version (spec 0005; GLOSSARY: Partner Library, Partner Kit, Kit Connection): per Starter Kit of the partner,
// the connected clients that have it, their version and which of the kit's items they changed. For Owners and Admins of a
// Workspace with the partner features.
// Visibility: install facts only, from ee/partner-kits; a client shows as its Workspace's name, nothing it holds.
import Link from "next/link";
import { redirect } from "next/navigation";
import { hasPartnerFeatures, listKitVersions, type ChangedItem } from "@ziffr/ee-partner-kits";
import { FormPage, PageCard } from "@/components/page-templates";
import { buttonVariants } from "@/components/ui/button";
import { isDemo } from "@/lib/auth";
import { currentActor } from "@/lib/viewer";

export const metadata = { title: "Who has which version" };

const KIND: Record<string, string> = {
  metric: "Metric Catalog entry", dashboard: "Dashboard Template", widget: "Widget Template", deck: "Deck Template", workflow: "Workflow Template",
  view: "View Design", theme: "Theme", look: "App Look",
};

const words = (i: ChangedItem) => `${i.name ?? "An item of the Starter Kit"}${i.kind ? ` (${KIND[i.kind] ?? "item"})` : ""}: ${i.removed ? "removed" : "changed"}`;

export default async function VersionsPage() {
  const actor = await currentActor();
  if (await isDemo() || (actor.role !== "owner" && actor.role !== "admin") || !(await hasPartnerFeatures(actor))) redirect("/developer");
  const kits = await listKitVersions(actor);
  return (
    <FormPage title="Who has which version" sub="What your clients installed from you, and what they changed in it.">
      {kits.length === 0 && (
        <PageCard title="Nothing installed yet">
          <p className="text-sm text-muted-foreground">A Starter Kit shows here once a client accepts your offer of it.</p>
          <Link href="/developer/library" className={buttonVariants({ variant: "outline", className: "mt-3 max-sm:h-11" })}>Open the library</Link>
        </PageCard>
      )}
      {kits.map((k) => (
        <PageCard key={k.packId} title={k.name}>
          <ul className="divide-y divide-border">
            {k.clients.map((c) => (
              <li key={c.connectionId} className="py-2 text-sm">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                  <p className="min-w-0 break-words font-medium">{c.client}</p>
                  <p className="text-muted-foreground">Version <span className="fig">{c.version}</span></p>
                </div>
                {c.changed.length === 0 ? <p className="text-xs text-muted-foreground">Nothing changed.</p> : (
                  <details>
                    <summary className="flex min-h-11 cursor-pointer items-center text-xs">{c.changed.length === 1 ? "1 item changed" : `${c.changed.length} items changed`}</summary>
                    <ul className="space-y-1 pb-1 text-xs text-muted-foreground">
                      {c.changed.map((i, n) => <li key={n} className="break-words">{words(i)}</li>)}
                    </ul>
                  </details>
                )}
              </li>
            ))}
          </ul>
        </PageCard>
      ))}
    </FormPage>
  );
}
