// New rating (spec 0122; GLOSSARY: Rating, Scale, Step): the form for a Metric whose values are Steps on a Scale. Anyone who may create a
// Metric sees it; whether the plan includes Ratings is read from Feature Access and only decides the message, the core refuses again.
import Link from "next/link";
import { notFound } from "next/navigation";
import { FormPage } from "@/components/page-templates";
import { Breadcrumb, BreadcrumbItem, BreadcrumbLink, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator } from "@/components/ui/breadcrumb";
import { getProfiles } from "@/lib/data";
import { currentActor, viewerId } from "@/lib/viewer";
import { can } from "@ziffr/core/actor";
import { featureAccess } from "@ziffr/core/feature-access";
import { RatingForm } from "./rating-form";

export default async function NewRatingPage() {
  const actor = await currentActor();
  if (!can(actor, "create")) notFound();
  const [access, profiles, viewer] = await Promise.all([featureAccess(actor, "goals_ratings"), getProfiles(), viewerId()]);
  return (
    <FormPage
      trail={<Breadcrumb><BreadcrumbList><BreadcrumbItem><BreadcrumbLink render={<Link href="/metrics/new" />}>New metric</BreadcrumbLink></BreadcrumbItem><BreadcrumbSeparator /><BreadcrumbItem><BreadcrumbPage>New rating</BreadcrumbPage></BreadcrumbItem></BreadcrumbList></Breadcrumb>}
      title="New rating"
      sub="A Metric whose values are Steps on a Scale, such as 1 to 5 or Off track to Done."
    >
      <RatingForm available={access.value !== false && access.value !== 0} people={profiles.map((p) => ({ id: p.id, name: p.name, role: p.role, color: p.color }))} viewer={viewer} />
    </FormPage>
  );
}
