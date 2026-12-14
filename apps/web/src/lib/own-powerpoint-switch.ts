// Whether the screens of Own PowerPoint files (spec 0118; GLOSSARY: Fill Spot, Filled Copy) are switched on. Off until
// ticket 10, so no release shows half of the feature: the pages, the upload route and the actions answer as not there.
// To try it on a development machine, start the app with ZIFFR_OWN_POWERPOINT=on in its environment.

/** True when the Installation was started with the switch on. Server only. */
export const ownPowerpointOn = (): boolean => process.env.ZIFFR_OWN_POWERPOINT === "on";
