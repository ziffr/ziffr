// Whether the screens of Own PowerPoint files (spec 0118; GLOSSARY: Fill Spot, Filled Copy) are shown. On by default;
// a self-hoster can hide them with ZIFFR_OWN_POWERPOINT=off. Then nothing links to them, and uploading and filling answer as
// not there; someone who still has files there can delete them.
// This is not the plan check: a Workspace also needs a plan that includes it or a trial, and the demo never has it.

/** True unless the Installation was started with ZIFFR_OWN_POWERPOINT=off. Server only. */
export const ownPowerpointOn = (): boolean => process.env.ZIFFR_OWN_POWERPOINT !== "off";
