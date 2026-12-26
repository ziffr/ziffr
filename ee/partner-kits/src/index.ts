// Partner Kits (GLOSSARY: Partner Kit, Feature Access), a paid feature (rule 9, ADR 0003). Each feature
// asks `assertPartnerFeatures` first. The free app runs without this package.
// The gate is re-exported so a feature here and its screen name the same one.
export { assertPartnerFeatures } from "@ziffr/core/feature-access";
export { partnerLeads } from "./leads";
export { fillDemoData, demoDataAllowedHere, type DemoDataFilled } from "./demo-fill";
export { addKitConnection, dropKitCode, endKitConnection, kitCode, listKitConnections } from "./connections";
export { acceptKitOffer, declineKitOffer, listKitClients, listKitOffers, offerKit, previewKitOffer, withdrawKitOffer, type KitClient, type KitOfferFacts, type KitOfferPreview, type KitOfferState } from "./offers";
export { tellManagersOfKitOffer, type KitOfferNotice } from "./offer-notice";
export { listLibraryForKey, offerLibraryKitWithKey, listWaitingKitOffersForKey } from "./api";
export { listKeyKitOffers, offerKitWithKey } from "./key-offers";
export { downloadFlow, keyKitFlows, listAcceptedFlows, reportKitFlows, waitingOfferFlows, type AcceptedFlow, type AcceptedKitFlows, type FlowResult } from "./flows";
export { type ShownFlow } from "./flow-files";
export { addRemoteClient, checkRemoteClient, listRemoteClients, offerToRemoteClient, removeRemoteClient, REMOTE_PROBLEM_WORDS, type RemoteClient, type RemoteProblem } from "./remote-clients";
export { addKitVersion, applyKit, hasPartnerFeatures, keptLibrary, listKitLibrary, removeKitVersion, type LibraryKit, type LibraryVersion } from "./library";
export { listKitVersions, type ChangedItem, type ClientVersion, type KitInUse } from "./versions";
