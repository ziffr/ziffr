"use client";
// An Installation Admin names another Organisation Admin where this User is the only one left who counts (GLOSSARY:
// Installation Admin, Organisation Admin). Names only; the core checks and audits.
import { NameAdminForm } from "@/components/name-admin-form";
import { loadInstallationSuccessors, nameInstallationSuccessor } from "@/app/installation-actions";

/** The form for one Organisation on a User's page. */
export function NameAdmin({ userId, organisation }: { userId: string; organisation: { organisationId: string; name: string } }) {
  return (
    <div className="mt-2">
      <NameAdminForm organisation={organisation} load={() => loadInstallationSuccessors(userId, organisation.organisationId)} add={(personId) => nameInstallationSuccessor(userId, organisation.organisationId, personId)} />
    </div>
  );
}
