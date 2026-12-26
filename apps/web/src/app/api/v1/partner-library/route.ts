// GET /api/v1/partner-library (GLOSSARY: Partner Library): the partner's library and its clients with what each was
// offered, names and versions only. Scope partner-kits:read, for Owners and Admins.
import { listLibraryForKey } from "@ziffr/ee-partner-kits";
import { json, keyRoute } from "@/lib/api";
import { PartnerLibrary } from "../schemas";

/** The library and the clients. */
export const GET = keyRoute("partner-kits:read", async (actor) => json(PartnerLibrary.parse(await listLibraryForKey(actor))));
