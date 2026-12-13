// Whether a person has an Organisation Block (GLOSSARY: Organisation Block; spec 0114): the one small read the people list, appointing
// an Admin and the paused page share, kept apart from the operations so none of them needs the others.
import { db } from "./db";

/** Whether the person has an Organisation Block for the Organisation (the account-wide block is `personBlocked`). */
export async function organisationBlockedPerson(organisationId: string, personId: string): Promise<boolean> {
  const { data, error } = await db().from("organisation_blocks").select("person_id").eq("organisation_id", organisationId).eq("person_id", String(personId).slice(0, 64)).maybeSingle();
  if (error) throw new Error("Ziffr could not check this account. Try again in a moment.");
  return !!data;
}

/** The Organisations that have paused this person, by name: for the page that tells them. Never what is inside a Workspace. */
export async function organisationsPausingAccessOf(personId: string): Promise<{ id: string; name: string; admins: string[] }[]> {
  const { data, error } = await db().rpc("organisation_blocks_of", { p_person: String(personId).slice(0, 64) });
  if (error) throw new Error("Ziffr could not check this account. Try again in a moment.");
  const out: { id: string; name: string; admins: string[] }[] = [];
  for (const o of (data ?? []) as { organisation_id: string; organisation_name: string }[]) {
    const { data: rows } = await db().from("organisation_admins").select("profiles(name)").eq("organisation_id", o.organisation_id);
    const admins = ((rows ?? []) as unknown as { profiles: { name: string | null } | null }[]).map((r) => r.profiles?.name || "").filter(Boolean).slice(0, 5);
    out.push({ id: o.organisation_id, name: o.organisation_name, admins });
  }
  return out;
}
