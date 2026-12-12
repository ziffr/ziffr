// The trail above a Pack page that sits under the Packs page (spec 0079; GLOSSARY: Pack): Workspace, Packs, then this page.
// It is also the way back to the Packs page, which these pages had as a plain link of its own.
import Link from "next/link";
import { Breadcrumb, BreadcrumbItem, BreadcrumbLink, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator } from "@/components/ui/breadcrumb";

/** "Workspace > Packs > page": Packs leads back to the list, at `href` where a view of it is meant. */
export function PacksTrail({ page, href = "/settings/starter-kits" }: { page: string; href?: string }) {
  return (
    <Breadcrumb>
      <BreadcrumbList>
        <BreadcrumbItem><BreadcrumbLink render={<Link href="/settings/workspace" />}>Workspace</BreadcrumbLink></BreadcrumbItem>
        <BreadcrumbSeparator />
        <BreadcrumbItem><BreadcrumbLink render={<Link href={href} />}>Starter Kits</BreadcrumbLink></BreadcrumbItem>
        <BreadcrumbSeparator />
        <BreadcrumbItem><BreadcrumbPage>{page}</BreadcrumbPage></BreadcrumbItem>
      </BreadcrumbList>
    </Breadcrumb>
  );
}
