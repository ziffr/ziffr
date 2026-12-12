// Peer standing (spec 0097; GLOSSARY: Peer standing, Feature Access): what the rest of Ziffr may import from this paid feature.
// `peerStandingOf` (the calculation without the gate) is deliberately not exported: the app reaches the numbers only through the gate.
export * from "./peer-allowance";
export * from "./gate";
export { peerStanding, QUARTILES_FROM } from "./standing";
export type { PeerInput, PeerPlace, FarOff, StandingResult, StandingRefusal } from "./standing";
export { standingTakeaway, standingChart, STANDING_METHOD } from "./takeaway";
export { askStanding, standingEntryState } from "./ask";
export type { StandingAnswer } from "./ask";
export * from "./anonymous";
export { holdsPortfolioGrant, showAnonymousControls, showOfferAnonymousSwitch } from "./anonymous-ui";
export { myAnonymousStandings, readAnonymousStanding, roundedForShow, NOT_AVAILABLE_WORDS } from "./anonymous-standing";
export type { AnonymousStanding, Band } from "./anonymous-standing";
