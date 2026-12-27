// Finding or making the person behind an email address (GLOSSARY: Installation Admin, Showcase Partner), for whoever
// holds the server: the Showcase operator and the automation set-up command. It checks no permission, so only those may call it.
import { randomUUID } from "node:crypto";
import { Refused } from "./actor";
import { db } from "./db";
import { isAddress } from "./mail";

/** The person with this address, made if there is none: an ordinary profile with the address and no sign-in (a Showcase-only Installation
 * has none; where there is one, a person who later proves the address takes the profile over, as for any profile without a sign-in). */
export async function personByAddress(address: unknown, make: boolean): Promise<string> {
  const email = typeof address === "string" ? address.trim().toLowerCase() : "";
  if (!isAddress(email)) throw new Refused("That is not an email address.");
  const { data, error: failed } = await db().from("profiles").select("id").eq("email", email).is("made_up_in", null).is("contact_workspace", null).limit(1);
  if (failed) throw new Error("The person could not be looked up.");
  if (data?.[0]) return data[0].id as string;
  if (!make) throw new Refused("No person has that address here.");
  const id = randomUUID();
  const { error } = await db().from("profiles").insert({ id, name: email.split("@")[0].slice(0, 60), role: "", color: "#6B7280", email });
  if (error) throw new Error("The person could not be made.");
  return id;
}
