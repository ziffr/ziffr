// The example tree file (spec 0131; GLOSSARY: Hierarchy): a few rows to fill in. For anyone who may not use
// Hierarchies, and in the demo, there is nothing here.
import { notFound } from "next/navigation";
import { isDemo } from "@/lib/auth";
import { currentActor } from "@/lib/viewer";
import { mayUseHierarchies, TREE_FILE_TEMPLATE } from "@ziffr/ee-hierarchies";

/** The template file. */
export async function GET() {
  if ((await isDemo()) || !mayUseHierarchies(await currentActor())) notFound();
  return new Response(TREE_FILE_TEMPLATE, {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": 'attachment; filename="hierarchy-template.csv"', "cache-control": "private, no-store" },
  });
}
