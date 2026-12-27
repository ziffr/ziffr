// The Partner Lead (GLOSSARY: Partner Lead): after an install, the installing person's own name and address, sent to
// the Marketplace for the partner who published the Starter Kit, and only when that person agreed to it.
import { checkSchema } from "@ziffr/pack/json-check";
import { MARKETPLACE_CONTRACT, MARKETPLACE_LEAD_PATH, MARKETPLACE_SCHEMAS, type PartnerLead } from "@ziffr/pack/marketplace";
import type { Actor } from "./actor";
import { db } from "./db";

/** What of an installed kit the lead names. */
export type LeadKit = { id: string };

/** The last trial day the install started or took up in one of these Workspaces, or null (a free kit). */
async function trialLastDay(packId: string, workspaceIds: string[]): Promise<string | null> {
  const { data, error } = await db().from("kit_terms").select("trial_last_day").in("workspace_id", workspaceIds).eq("pack_id", packId).limit(1);
  return error ? null : ((data?.[0]?.trial_last_day as string | undefined) ?? null);
}

/** The acting person's lead for a kit, or null where they have no name or address, or are made up. Read from the
 * database, never from the browser: nobody can send another person's details. */
export async function partnerLeadOf(actor: Actor, kit: LeadKit, partner: string, workspaceIds: string[]): Promise<PartnerLead | null> {
  const { data, error } = await db().from("profiles").select("name, email, made_up_in").eq("id", actor.personId).maybeSingle();
  if (error || !data || data.made_up_in) return null;
  const name = String(data.name ?? "").replace(/\p{C}+/gu, " ").trim();
  const trialEndsOn = await trialLastDay(kit.id, workspaceIds);
  const lead: PartnerLead = {
    id: kit.id,
    name: [...name].slice(0, 120).join(""),
    email: String(data.email ?? ""),
    consent: true,
    partner,
    ...(trialEndsOn ? { trialEndsOn } : {}),
  };
  return checkSchema(MARKETPLACE_SCHEMAS.leadRequest, lead).length ? null : lead;
}

/** Sends the lead with `post` (the Marketplace's transport). Never throws: the install it follows has happened and
 * stays, whatever becomes of the lead. */
export async function sendPartnerLead(actor: Actor, kit: LeadKit, partner: string, workspaceIds: string[], post: (path: string, body: string, maxBytes: number) => Promise<number>): Promise<boolean> {
  try {
    const lead = await partnerLeadOf(actor, kit, partner, workspaceIds);
    if (!lead) return false;
    const status = await post(MARKETPLACE_LEAD_PATH, JSON.stringify(lead), MARKETPLACE_CONTRACT.statusBytes);
    if (status >= 200 && status < 300) return true;
    console.error(`The partner lead for ${kit.id} was not taken (${status}).`);
  } catch {
    console.error(`The partner lead for ${kit.id} could not be sent.`);
  }
  return false;
}
