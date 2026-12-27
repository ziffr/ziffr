// Make a Hierarchy from a tree file (spec 0131; GLOSSARY: Hierarchy): choose the file, look at the tree, confirm. Only an
// Owner or Admin finds the page; the core decides again on the preview and on the confirm.
import { notFound } from "next/navigation";
import { FormPage } from "@/components/page-templates";
import { isDemo } from "@/lib/auth";
import { currentActor } from "@/lib/viewer";
import { featureAccess } from "@ziffr/core/feature-access";
import { mayUseHierarchies } from "@ziffr/ee-hierarchies";
import { TreeFileScreen } from "./screen";

export default async function NewHierarchyPage() {
  const [demo, actor] = await Promise.all([isDemo(), currentActor()]);
  if (demo || !mayUseHierarchies(actor)) notFound();
  const access = await featureAccess(actor, "hierarchies");
  return (
    <FormPage title="New Hierarchy" keepOnPhone sub="Nothing is made until you have looked at the preview and pressed the button.">
      {access.value === false
        ? <p className="text-sm">Making a Hierarchy needs a paid plan. Hierarchies you already have stay readable.</p>
        : <TreeFileScreen thisYear={`${new Date().getFullYear()}-01`} />}
    </FormPage>
  );
}
