// The Workspace's Hierarchies (spec 0131; GLOSSARY: Hierarchy). Only an Owner or Admin finds the page; the core decides
// again on every read.
import Link from "next/link";
import { notFound } from "next/navigation";
import { FormPage } from "@/components/page-templates";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { PHONE_BUTTON } from "@/app/setup/phone";
import { isDemo } from "@/lib/auth";
import { currentActor } from "@/lib/viewer";
import { cn } from "@/lib/utils";
import { listHierarchies, mayUseHierarchies } from "@ziffr/ee-hierarchies";

export default async function HierarchiesPage() {
  const [demo, actor] = await Promise.all([isDemo(), currentActor()]);
  if (demo || !mayUseHierarchies(actor)) notFound();
  const all = await listHierarchies(actor);
  return (
    <FormPage title="Hierarchies" keepOnPhone sub="A tree of items with owners, such as a sales organisation or a product range.">
      {all.length > 0 && (
        <Card>
          <CardContent>
            <ul className="divide-y">
              {all.map((h) => (
                <li key={h.id}>
                  <Link href={`/hierarchies/${h.id}`} className="flex min-h-11 items-center justify-between gap-3 py-2 hover:underline">
                    <span className="min-w-0 break-words font-medium">{h.name}</span>
                    <span className="shrink-0 text-sm text-muted-foreground">{h.items === 1 ? "1 item" : `${h.items} items`}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}
      {all.length === 0 && <p className="text-sm text-muted-foreground">No Hierarchy yet. Make one from a file with a row per item.</p>}
      <div><Link href="/hierarchies/new" className={cn(buttonVariants(), PHONE_BUTTON)}>New Hierarchy from a file</Link></div>
    </FormPage>
  );
}
