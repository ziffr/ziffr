// Licensing gate (spec 0087 ticket 1A; GLOSSARY: Feature Access, Catalogue, License): the ONE switch that says whether the free
// defaults and Licenses decide what an Installation without Ziffr Cloud may use. It is a constant in the code on purpose: no
// environment variable, Installation Setting, request or flag may turn the licensing check off or on (spec 0087, "Making a
// bypass not trivial" (a)); `licensing-no-off-switch.test.ts` fails if one is added. Ticket 8 changes it in a release.
// While false, an Installation without Ziffr Cloud has every key on / no limit, exactly as before spec 0087.
/** Whether licensing is enforced for an Installation without Ziffr Cloud; a constant, never a setting. */
export const LICENSING_ENFORCED: boolean = false;
