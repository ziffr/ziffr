// Values for many cells of one Hierarchy from a file (spec 0131; GLOSSARY: Hierarchy, Hierarchy cell, Submitter): choose a
// CSV with a row per item and number, see what each row would do, then record. Found only by someone who may open the
// Hierarchy; the core decides again on every row.
import { notFound } from "next/navigation";
import { FormPage } from "@/components/page-templates";
import { isDemo } from "@/lib/auth";
import { currentActor } from "@/lib/viewer";
import { itemsToOpen, mayUseHierarchies } from "@ziffr/ee-hierarchies";
import { ValueFileScreen } from "./screen";

export default async function HierarchyValuesPage({ searchParams }: { searchParams: Promise<{ h?: string }> }) {
  const [demo, actor, { h }] = await Promise.all([isDemo(), currentActor(), searchParams]);
  if (demo) notFound();
  const hierarchy = (await itemsToOpen(actor)).find((x) => x.hierarchyId === h);
  if (!hierarchy) notFound();
  return (
    <FormPage title="Send values from a file" keepOnPhone sub={hierarchy.name}>
      <ValueFileScreen hierarchyId={hierarchy.hierarchyId} canName={mayUseHierarchies(actor)} />
    </FormPage>
  );
}
