// The Organisation headings of the Workspace switcher (GLOSSARY: Organisation, Workspace; #2116). Pure rule, no database.
// The implicit Organisation holds Workspaces made before per-person Organisations and its stored name is an internal word:
// it is never given out, so the browser cannot show it. Its Workspaces simply have no label and are listed first.
// A person's Practice Workspace (and the personal Organisation it sits in) is no reason for a heading: only Organisations that
// hold a real Workspace count, and the Practice Workspace is listed last, without a heading.

/** A Workspace with the Organisation it belongs to, as read for the switcher. */
export type WorkspaceOrganisationRow = { id: string; organisation: { id: string; name: string; implicit: boolean } | null; practice?: boolean };

/** Workspace id to Organisation name, only for a person in two or more Organisations that hold a real Workspace and never for
 * the implicit one or a Practice Workspace (those have no entry); null when there is nothing to group. */
export function switcherOrganisationLabels(rows: WorkspaceOrganisationRow[]): Map<string, string> | null {
  const labels = new Map<string, string>();
  const orgs = new Set<string>();
  for (const r of rows) {
    if (!r.organisation || r.practice) continue;
    orgs.add(r.organisation.id);
    if (!r.organisation.implicit) labels.set(r.id, r.organisation.name);
  }
  return orgs.size > 1 ? labels : null;
}

/** The Workspaces in the order the switcher lists them: those without a heading first, then each Organisation together in the
 * order it first appears, and the Practice Workspace last, as a group of its own. */
export function orderForSwitcher<T extends { organisation?: string; practice?: boolean }>(items: T[]): T[] {
  const real = items.filter((w) => !w.practice);
  const order = ["", ...new Set(real.map((w) => w.organisation ?? ""))];
  return [...[...real].sort((a, b) => order.indexOf(a.organisation ?? "") - order.indexOf(b.organisation ?? "")), ...items.filter((w) => w.practice)];
}
