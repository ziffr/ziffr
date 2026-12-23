// The Workspace's Hierarchies (spec 0131; GLOSSARY: Hierarchy): for everyone, the items they may open; for an Owner or
// Admin also the way to set a tree up. The core decides again on every read.
import Link from "next/link";
import { notFound } from "next/navigation";
import { FormPage, PageCard } from "@/components/page-templates";
import { buttonVariants } from "@/components/ui/button";
import { PHONE_BUTTON } from "@/app/setup/phone";
import { isDemo } from "@/lib/auth";
import { currentActor } from "@/lib/viewer";
import { cn } from "@/lib/utils";
import { itemsToOpen, mayUseHierarchies } from "@ziffr/ee-hierarchies";

export default async function HierarchiesPage() {
  const [demo, actor] = await Promise.all([isDemo(), currentActor()]);
  if (demo) notFound();
  const admin = mayUseHierarchies(actor);
  const all = await itemsToOpen(actor);
  if (!admin && all.length === 0) notFound();
  return (
    <FormPage title="Hierarchies" keepOnPhone sub="Items with owners, one level below another, such as a sales organisation or a product range.">
      {all.map((h) => (
        <PageCard key={h.hierarchyId} title={h.name} action={admin ? <Link href={`/hierarchies/${h.hierarchyId}`} className="inline-flex min-h-11 items-center text-sm underline underline-offset-4" aria-label={`Set up ${h.name}`}>Set up</Link> : undefined}>
          {h.items.length === 0 ? <p className="text-sm text-muted-foreground">No item this month.</p> : (
            <ul className="divide-y">
              {h.items.map((i) => (
                <li key={i.id}>
                  <Link href={`/hierarchies/items/${i.id}`} className="flex min-h-11 items-center justify-between gap-3 py-2 hover:underline">
                    <span className="min-w-0 break-words font-medium">{i.name}</span>
                    <span aria-hidden className="shrink-0 text-muted-foreground">›</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {h.items.length > 0 && <Link href={`/hierarchies/values?h=${h.hierarchyId}`} className="inline-flex min-h-11 items-center text-sm underline underline-offset-4" aria-label={`Send values from a file for ${h.name}`}>Send values from a file</Link>}
        </PageCard>
      ))}
      {admin && all.length === 0 && <p className="text-sm text-muted-foreground">No Hierarchy yet. Make one from a file with a row per item.</p>}
      {admin && <div><Link href="/hierarchies/new" className={cn(buttonVariants(), PHONE_BUTTON)}>New Hierarchy from a file</Link></div>}
    </FormPage>
  );
}
