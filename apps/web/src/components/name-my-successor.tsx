"use client";
// The signed-in person's own choice of another Organisation Admin (GLOSSARY: Organisation Admin): on Your settings and on the
// Download my data page, which also opens without a Workspace.
import { NameAdminForm } from "@/components/name-admin-form";
import { appointAdminSuccessor, loadAdminSuccessors } from "@/app/settings-actions";

/** The form for one Organisation the person is the last Admin of. */
export function NameMySuccessor({ organisation }: { organisation: { organisationId: string; name: string } }) {
  return <NameAdminForm organisation={organisation} load={() => loadAdminSuccessors(organisation.organisationId)} add={(personId) => appointAdminSuccessor(organisation.organisationId, personId)} />;
}
