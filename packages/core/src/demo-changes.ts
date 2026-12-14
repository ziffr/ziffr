// What a visitor of the demo may change (GLOSSARY: Demo Mode; spec 0051, ticket 4): the core's own list of every
// server action, in the keys of the demo walk (`apps/web/src/app/demo-read-only.db.test.ts`: the file under `app/`
// and the export, "canvas-actions:placeWidget"), classified as the database's allow-list is (`demo_open_tables`). It is
// pure, so the classification and the test that no action is missing are tried without a database.
//
// Ticket 4 made every change `blocked`; each opening ticket of spec 0051 moves its keys from `not-yet` to `OPEN` or
// `LIMITED` here and nowhere else (ticket 8: the work around a value, recording, approving, locking, the Workflows' run to the
// Outbox, Stand-ins, Away; ticket 9: dashboards, widgets, the Pool, Themes of a visitor's own, Versions and templates; ticket 11: Metrics, Targets, Tags, Questions and Tasks, Shares and Groups among the made-up people, the preferred channel; ticket 10: decks, their templates and slide layouts, and Snapshots). `demoAllows` says no to everything unless the setting is in effect, so with it off the demo is as read-only as
// before. The database's list still has to hold the tables an action writes, so a forgotten line refuses a visitor and
// opens nothing. The classification only ever opens what the database would also let through.
import { demoChangesInEffect } from "./demo-reset-decision";
import { settingsInEffectNow } from "./settings-in-effect";

/** Why a change stays refused in the demo; `not-yet` is everyday work a later ticket of spec 0051 opens. */
export type BlockedReason = "reaches-outside" | "sends" | "changes-what-everyone-sees" | "does-nothing" | "not-yet";

/** How the demo treats one server action: it `reads` or `outside` (never a change to the demo), is `open`, `limited` by
 * the limit named by its key (spec 0051's Limits), or `blocked` with its reason. */
export type DemoClass =
  | { class: "reads" }
  | { class: "outside" }
  | { class: "open" }
  | { class: "limited"; limit: string }
  | { class: "blocked"; reason: BlockedReason };


/** Server actions that only read or preview, and change nothing, so they are never refused. */
const READS: readonly string[] = [
  "approval-hand-over-actions:approvalTakers",
  "settings/release-lists/actions:previewAddMetric",
  "access-actions:whoCanSee",
  "access-actions:accessWays",
  "access-actions:pendingShares",
  "access-actions:hiddenPlacementCount",
  "actions:simulateMessage",
  "setup/actions:readSetupSteps",
  "canvas-actions:getHistory",
  "canvas-actions:offeredPick",
  "connector-actions:simulatePromptAnswer",
  "connector-actions:simulateReply",
  "connector-actions:simulateTicketClose",
  "convert-actions:deckChoices",
  "dashboard-template-actions:draftDashboardTemplate",
  "deck-actions:deckShareLeftOut",
  "deck-file-actions:readDeckForFile",
  "metric-actions-actions:metricActions",
  "metric-about-actions:metricAboutAction",
  "observation-actions:observationDetailsAction",
  "pack-actions:exportAsPack",
  "pack-actions:themeLogoPreview",
  "pack-guide-actions:checkPackDescription",
  "pack-guide-actions:describePack",
  "pack-guide-actions:readPackGuide",
  "pack-guide-actions:readPackGuides",
  "metric-delete-actions:previewMetricDelete",
  "content/actions:previewContentDeleteAction",
  "paste-actions:pasteTemplateFile",
  "paste-actions:pasteReasonsFor",
  "paste-actions:previewPaste",
  "picker-actions:pickerExample",
  "picker-actions:pickerList",
  "picker-actions:pickerRun",
  "picker-actions:standingRun",
  "picker-actions:standingState",
  "home-waiting-actions:approvalAbout",
  "home-waiting-actions:giveAllForm",
  "quick-look-actions:metricQuickLook",
  "search-actions:searchEverything",
  "search-actions:searchStart",
  "series-actions:sameNamedMetrics",
  "snapshot-actions:snapshotChoices",
  "tag-actions:tagImpact",
  "team-actions:inviteGateNow",
  "theme-actions:themeLogoSource",
  "version-actions:listVersions",
  "view-link-actions:deletedInLink",
  "view-link-actions:emptyInLink",
  "view-link-actions:offeredInLink",
  "view-link-actions:listViewLinks",
  "view-link-actions:shownSnapshots",
  "view-link-actions:tagListsToFix",
];

/** Server actions that act outside the demo Workspace (signing in, the Installation, a trial's guide) or only choose
 * whose view is shown: a visit does not reach them. */
const OUTSIDE: readonly string[] = [
  "act/action-link-actions:actOnLink",
  "act/action-link-actions:openLink",
  "act/action-link-actions:reportNotMe",
  "act/action-link-actions:allowLinksAgain",
  "act/action-link-actions:allowLinksAgainFor",
  "act/action-link-actions:reopenLinkedQuestion",
  "actions:setViewer",
  "r/recipient-actions:askForLink",
  "r/recipient-actions:confirmNumber",
  "r/recipient-actions:leaveReader",
  "r/recipient-actions:makeSpreadsheetLink",
  "r/recipient-actions:stopSpreadsheetLink",
  "r/recipient-actions:redeemLink",
  "auth-actions:acceptInvite",
  "auth-actions:askToJoin",
  "auth-actions:deleteNewAccount",
  "auth-actions:endMyTrial",
  "auth-actions:sendSignInLink",
  "auth-actions:signInAsInvited",
  "auth-actions:signInAgainForExport",
  "auth-actions:signInAgainForMyData",
  "auth-actions:signInAgainForSecondFactor",
  "auth-actions:signInWith",
  "auth-actions:signOut",
  "auth-actions:switchWorkspace",
  "auth-actions:takeInvitedAddress",
  "showcase/actions:switchShowcaseViewer",
  "showcase/actions:openShowcaseWithWord",
  "showcase/partner/actions:extendShowcaseAction",
  "showcase/partner/actions:deleteShowcaseAction",
  "showcase/partner/actions:revokeKeyAction",
  "showcase/partner/actions:makeWordAction",
  "showcase/partner/actions:revokeWordAction",
  "showcase/partner/upload/actions:uploadShowcaseAction",
  "showcase/partner/upload/actions:jobStateAction",
  "first-steps/actions:makeWorkspace",
  "first-steps/actions:saveAnswers",
  "first-steps/actions:savePicks",
  "first-steps/actions:addFirstMetric",
  "first-steps/actions:hideNextStepLine",
  "first-steps/actions:leaveFirstSteps",
  "use-pack/actions:leaveFirstSteps",
  "first-steps/actions:readSet",
  "first-steps/actions:readSets",
  "first-steps/value-actions:askByEmail",
  "first-steps/value-actions:chooseProvider",
  "first-steps/value-actions:emailAgain",
  "first-steps/value-actions:lookForValue",
  "first-steps/value-actions:pickValueMetric",
  "first-steps/value-actions:readDone",
  "first-steps/value-actions:readFirstValue",
  "first-steps/value-actions:readSender",
  "first-steps/value-actions:typeValue",
  "use-pack/actions:checkPackStart",
  "use-pack/actions:takePackStartStep",
  "use-pack/actions:readPackInvite",
  "use-pack/actions:readPackNext",
  "use-pack/actions:finishPackNext",
  "use-pack/actions:sendPackNumber",
  "use-pack/actions:askPeopleNow",
  "use-pack/actions:confirmPackCheck",
  "use-pack/actions:invitePeople",
  "use-pack/actions:choosePackProviders",
  "use-pack/actions:savePackNumbers",
  "use-pack/actions:readHolderPlan",
  "use-pack/actions:changeHolder",
  "second-factor-actions:startSecondFactor",
  "second-factor-actions:giveSecondFactorCode",
  "installation-license-actions:uploadLicense",
  "installation-actions:addInstallationAdmin",
  "installation-actions:blockUser",
  "installation-actions:endAccessAgain",
  "installation-actions:extendTrial",
  "installation-actions:signOutUser",
  "installation-actions:signOutEverywhere",
  "installation-actions:unblockUser",
  "installation-actions:closeWorkspace",
  "installation-actions:reopenWorkspace",
  "installation-actions:deleteUserAccount",
  "installation-actions:cancelWaitingDeletion",
  "installation-actions:changeWorkspaceKey",
  "installation-actions:checkTelegram",
  "installation-actions:claimInstallation",
  "installation-actions:confirmMailServerName",
  "installation-actions:createInstallationAnnouncement",
  "installation-actions:deleteInstallationAnnouncement",
  "installation-actions:liftMailBlock",
  "installation-actions:makeInboundSecret",
  "installation-actions:makePracticeWorkspace",
  "installation-actions:makeUsageKey",
  "installation-actions:removeInstallationAdmin",
  "installation-actions:requestAccountDeletion",
  "installation-actions:replyTestStatus",
  "installation-actions:revokeUsageKey",
  "installation-actions:saveInstallationSettings",
  "installation-actions:receiveTestEmail",
  "installation-actions:sendTestEmail",
  "installation-actions:setInstallationAnnouncementActive",
  "installation-actions:setWorkspaceLimit",
  "installation-actions:startOverPracticeWorkspace",
  "installation-actions:startReplyTest",
  "installation-actions:startTelegramTest",
  "installation-actions:telegramTestStatus",
  "installation-actions:updateInstallationAnnouncement",
  "installation-feedback-actions:approveFeedbackAction",
  "installation-feedback-actions:rejectFeedbackAction",
  "oauth/authorize/actions:answerConsent",
  "pack-actions:tryAsPack",
  "settings-actions:setAppearance",
  "try/n8n/actions:makeN8nKey",
  "workspace-import-actions:openImported",
  // A Person Move file of the signed-in person: the demo has no account of its own, and the action refuses there itself.
  "person-move-actions:previewPersonMoveAction",
  "person-move-actions:importPersonMoveAction",
];

/** What is refused, by why. */
const BLOCKED: Record<BlockedReason, readonly string[]> = {
  // A person, key, address, file or fetch outside the demo: a profile, a Feed or Access Key, a View Link, a Calendar
  // Link, a Pack, a View Design, a Theme file, feedback filed on GitHub.
  "reaches-outside": [
    // Ask again sends a message to a colleague; the demo asks nobody (spec 0080).
    "home-stuck-actions:askAgain",
    "settings/release-lists/actions:addMetric",
    "settings/release-lists/actions:checkDomain",
    "settings/release-lists/actions:revokeAccess",
    "settings/release-lists/actions:hideEverything",
    "settings/release-lists/actions:eraseRecipient",
    "settings/release-lists/actions:makeList",
    "settings/release-lists/actions:releaseDomain",
    "settings/release-lists/actions:startDomain",
    "settings/release-lists/actions:withdraw",
    "settings/release-lists/actions:setReminder",
    "assistant-actions:disconnectAssistant",
    "assistant-actions:disconnectAssistantEverywhere",
    "assistant-actions:setAssistantScopes",
    "assistant-actions:makeAssistantDefault",
    "assistant-actions:addAssistantWorkspace",
    "calendar-link-actions:makeCalendarLink",
    "calendar-link-actions:revokeCalendarLink",
    "calendar-link-actions:setCalendarNoNames",
    "spreadsheet-link-actions:makeSpreadsheetLink",
    "spreadsheet-link-actions:revokeSpreadsheetLink",
    "spreadsheet-link-actions:setSpreadsheetLinks",
    "design-actions:addViewDesign",
    "design-actions:removeViewDesign",
    "feed-actions:addFeedToMetric",
    "feed-actions:createFeed",
    "feed-actions:createFeedKey",
    "feed-actions:deleteFeed",
    "feed-actions:removeFeedFromMetric",
    "feed-actions:renameFeed",
    "feed-actions:revokeFeedKey",
    "feed-actions:setFeedWinsOverPeople",
    "feed-template-actions:downloadFeedTemplate",
    "feedback-actions:myFeedback",
    "feedback-actions:myFeedbackThread",
    "feedback-actions:replyToMyFeedback",
    "feedback-actions:sendFeedback",
    "key-actions:createKey",
    "key-actions:revokeKey",
    "pack-actions:drawMarketplacePacks",
    "pack-actions:offerDashboardPacks",
    "pack-actions:installFromTheMarketplace",
    "pack-actions:installIncludedPackFile",
    "settings/usage/actions:setUpUsageFigures",
    "pack-actions:installPack",
    "pack-actions:readFromMarketplace",
    "pack-actions:readIncludedPackFile",
    "pack-actions:readIncludedUpdatePlan",
    "pack-actions:readMarketplaceUpdatePlan",
    "pack-actions:readPack",
    "pack-actions:readUninstallPlan",
    "pack-actions:readUpdate",
    "pack-actions:comparePackDraftFile",
    "pack-actions:downloadPackDraftFile",
    "pack-actions:removePackDraft",
    "pack-actions:replacePackDraftFile",
    "pack-actions:uploadPackDraftFile",
    "pack-actions:importDraftFromGithub",
    "pack-actions:checkDraftOnGithub",
    "pack-actions:searchPacks",
    "pack-actions:takeOffer",
    "pack-actions:uninstall",
    "pack-actions:updateFromTheMarketplace",
    "pack-actions:updateIncludedPackFile",
    "pack-actions:updatePack",
    "pack-draft-actions:addPickToDraft",
    "pack-draft-actions:createDraftFromPick",
    "pack-draft-actions:previewRetake",
    "pack-draft-actions:takeItAgain",
    "pack-draft-actions:previewRemoval",
    "pack-draft-actions:removeDraftItem",
    "pack-draft-actions:saveDraftAbout",
    "pack-draft-actions:saveDraftMadeFor",
  "pack-draft-actions:saveDraftSetUp",
    "pack-draft-actions:prepareDraftHandOver",
    "pack-draft-actions:keepDraftStatusKey",
    "pack-draft-actions:checkDraftStatus",
    "pack-draft-actions:checkDraftStatuses",
    "pack-setup-actions:packSetup",
    "pack-setup-actions:planSetUp",
    "pack-setup-actions:fillMadeUpNumbers",
  "pack-setup-actions:lineStart",
    "pack-setup-actions:setUpPack",
    "pack-setup-actions:pickMetrics",
    "deck-mail-actions:pressSend",
    "deck-mail-actions:declineMail",
    "deck-mail-actions:removeAddress",
    "share-proposal-actions:confirmProposal",
    "team-actions:addContact",
    "team-actions:removeContact",
    "share-proposal-actions:declineProposal",
    "theme-actions:importTheme",
    "settings-actions:createQuickAddAddress",
    "settings-actions:removeQuickAddAddress",
    "view-link-actions:createViewLink",
    "view-link-actions:fixListsForLink",
    "view-link-actions:revokeViewLink",
    "view-link-actions:revokeWorkspaceViewLink",
    "view-link-actions:setViewLinkNames",
  ],
  // Messages: email, Slack, Telegram, an invitation, a Webhook.
  sends: [
    "settings/release-lists/actions:publish",
    "settings/release-lists/actions:invite",
    "settings/release-lists/actions:sendNoticesAgain",
    "connector-actions:connectSlack",
    "submitter-actions:addSubmitter",
    "submitter-actions:askToGetEmailsAgain",
    "connector-actions:disconnectSlack",
    "connector-actions:setSlackHere",
    "connector-actions:disconnectTeams",
    "connector-actions:emailRemindersAgain",
    "connector-actions:sendScreenLink",
    "connector-actions:sendTestMessage",
    "connector-actions:setPracticeWay",
  "connector-actions:setTelegram",
    "connector-actions:slackLinkCode",
    "connector-actions:slackRemindersAgain",
    "connector-actions:teamsConnectCode",
    "connector-actions:teamsFormLinkStart",
    "connector-actions:teamsLinkCode",
    "connector-actions:teamsOptBackIn",
    "connector-actions:unlinkTeams",
    "connector-actions:telegramFormLinkStart",
    "connector-actions:telegramLinkStart",
    "connector-actions:telegramRemindersAgain",
    "connector-actions:telegramUnlink",
    "connector-actions:unlinkSlack",
    "connector-actions:connectWhatsApp",
    "connector-actions:disconnectWhatsApp",
    "connector-actions:setWhatsAppCap",
    "connector-actions:setWhatsAppHere",
    "connector-actions:setWhatsAppMarketingAllowed",
    "connector-actions:whatsappTemplatesSubmitAgain",
    "connector-actions:whatsappFormLinkStart",
    "connector-actions:whatsappLinkStart",
    "connector-actions:whatsappUnlink",
    "personal-webhook-actions:createPersonalWebhook",
    "personal-webhook-actions:deletePersonalWebhook",
    "personal-webhook-actions:forgetHiddenPersonalMetrics",
    "personal-webhook-actions:removePersonalWebhook",
    "personal-webhook-actions:replacePersonalWebhookSecret",
    "personal-webhook-actions:sendTestPersonalWebhook",
    "personal-webhook-actions:setPersonalWebhookEnabled",
    "personal-webhook-actions:setPersonalWebhooksAllowed",
    "personal-webhook-actions:updatePersonalWebhook",
    "team-actions:createInviteLink",
    "team-actions:inviteEveryone",
    "team-actions:inviteAndShare",
    "team-actions:inviteMember",
    "team-actions:resendInvitation",
    "team-actions:revokeInvitation",
    "team-actions:withdrawPendingShare",
    "webhook-actions:createWebhook",
    "webhook-actions:deleteWebhook",
    "webhook-actions:replaceWebhookSecret",
    "webhook-actions:resendWebhookSend",
    "webhook-actions:sendTestWebhook",
    "webhook-actions:setWebhookEnabled",
    "webhook-actions:updateWebhook",
  ],
  // The Workspace's own settings, its people and roles, Retention: what every visitor sees would change for all of them.
  "changes-what-everyone-sees": [
    // The Metric's owner takes it off dashboards and decks they cannot see: the demo's visitors share one set of dashboards.
    "access-actions:takeMetricOffHidden",
    // Who pays for the Workspace (spec 0081): an offer, a take-over, an answer or a withdrawal changes it for every Owner.
    "settings/workspace/billing-actions:offerBillingTo",
    "settings/workspace/billing-actions:takeOverBilling",
    "settings/workspace/billing-actions:acceptBillingOffer",
    "settings/workspace/billing-actions:declineBillingOffer",
    "settings/workspace/billing-actions:withdrawBillingOffer",
    "setup/actions:saveAboutYou",
    "setup/actions:skipStep",
    "setup/actions:hideSetup",
    "setup/actions:reopenSetup",
    "total-actions:addTotalPart",
    "total-actions:closeTotal",
    "total-actions:createTotal",
    "total-actions:openTotal",
    "total-actions:previewTotalOpening",
    "total-actions:removeTotalPart",
    "total-actions:setTotalPartPeriods",
    "total-actions:setTotalTargets",
    "retention-actions:applyRetentionToAll",
    "retention-actions:cancelMetricRetention",
    "retention-actions:previewRetention",
    "retention-actions:previewRetentionForAll",
    "retention-actions:setMetricRetention",
    "retention-actions:setWorkspaceRetention",
    "settings-actions:renameWorkspace",
    "settings-actions:setAnswerLanguages",
    "settings-actions:setAttainmentMethod",
    "settings-actions:setQuickAdd",
    "settings-actions:setAcceptsOffers",
    "settings-actions:renameOrganisation",
    "organisation/people/actions:makeOrganisationAdmin",
    "organisation/people/actions:stepDownAsOrganisationAdmin",
    "organisation/people/actions:blockOrganisationPerson",
    "organisation/people/actions:unblockOrganisationPerson",
    "paused/actions:askToLookAgain",
    "organisation/people/actions:fileRemovalRequest",
    "settings/organisation-requests/actions:approveRemoval",
    "organisation/requests/actions:fileAddRequest",
    "organisation/requests/actions:withdrawRequest",
    "settings/organisation-requests/actions:approveRequest",
    "settings/organisation-requests/actions:declineRequest",
    "settings/organisation-requests/actions:setAddWithoutAskingSwitch",
    "offer-actions:makeOffer",
    "offer-actions:withdrawOffer",
    "offer-actions:setOfferBeyond",
    "offer-actions:setOfferCalculations",
    "offer-actions:setOfferAnonymous",
    "anonymous-view-actions:publishView",
    "anonymous-view-actions:withdrawView",
    "offer-actions:resumeCalculation",
    "settings-actions:setEmailReminders",
    "settings-actions:setMyQuietHours",
    "settings-actions:setMyBusinessFunction",
    "settings-actions:requestAccountDeletion",
    "settings-actions:confirmAccountDeletion",
    "settings-actions:keepMyAccount",
    "settings-actions:requestWorkspaceDeletion",
    "settings-actions:cancelWorkspaceDeletion",
    "settings-actions:deleteWorkspaceNow",
    "settings-actions:setMySettableLimit",
    "settings-actions:setNumberStyle",
    "settings-actions:setUsageDigestOn",
    "settings-actions:setWorkspaceProfile",
    "settings-actions:setWorkspaceQuietHours",
    "settings-actions:setWorkspaceSettableLimit",
    "settings-actions:setYearStart",
    "settings-actions:createWorkspaceAnnouncement",
    "settings-actions:updateWorkspaceAnnouncement",
    "settings-actions:setWorkspaceAnnouncementActive",
    "settings-actions:deleteWorkspaceAnnouncement",
    "settings-actions:updateMyProfile",
    "size-actions:archiveForRoom",
    "team-actions:changeRole",
    "team-actions:decideJoin",
    "team-actions:removeMemberWithHandover",
    "team-actions:setDomainJoining",
    "team-actions:setHeldRole",
    "team-actions:setWorkspaceClock",
    "team-actions:transferOwnership",
    "content/actions:revokeTickedLinks",
    "content/actions:handOverTicked",
    "content/actions:createTickedLinks",
    "content/actions:handOverEverything",
    "content/actions:deleteContentAction",
    "usage-actions:archiveUnused",
    "theme-actions:setDefaultTheme",
    "theme-actions:setDefaultFontSet",
  ],
  // Promises what does not happen in the demo (an Alert, a Heads-up, an automatic Snapshot) or records nothing there.
  "does-nothing": [
    // The demo holds no Offer, so no Offered Metric exists there to write notes on (issue #2524).
    "metrics/offered/[id]/notes-actions:addNote",
    "metrics/offered/[id]/notes-actions:startThread",
    "metrics/offered/[id]/notes-actions:replyThread",
    "metrics/offered/[id]/notes-actions:deleteNote",
    // The demo asks for each figure in a message of its own, so no combined form link exists there (spec 0064).
    "actions:submitCombinedWebForm",
    // The demo takes no note, so it asks for none and no form holds a code to save one with (spec 0064).
    "value-note-actions:saveFormNote",
    // The demo keeps no record of what was sent, so there is nothing to undo there.
    "series-actions:undoRecordedValue",
    "series-actions:undoRecordedValues",
    // Raw Records are closed to the demo (visitors change figures through observations), so there are no readings to fold there.
    "metrics/[slug]/consolidate-actions:consolidateReadings",
    // Quick add is off in the demo: nothing is recorded or kept, and no choice is remembered (spec 0077).
    "send/actions:sendQuickValue",
    "send/actions:finishKept",
    "send/actions:createOffered",
    "send/actions:discardKept",
    "send/actions:forgetChoice",
    "alert-actions:createAlert",
    "alert-actions:deleteAlert",
    "alert-actions:updateAlert",
    "deck-actions:noteDeckExport",
    "feedback-prompt-actions:feedbackPromptShown",
    "feedback-prompt-actions:sayWhatIsMissing",
    "feedback-prompt-actions:stopFeedbackPrompt",
    "heads-up-actions:markHeadsUpNotUseful",
    "heads-up-actions:muteHeadsUpMetric",
    "heads-up-actions:setHeadsUpChoices",
    "heads-up-actions:unmuteHeadsUpMetric",
    "worth-a-look-actions:dismissWorthALook",
    // The demo sends no Tips and asks nobody (spec 0091).
    "tip-actions:chooseTips",
    "snapshot-actions:setAutoSnapshots",
    "tell-actions:setTellStopped",
    "workflow-actions:runTodayNow",
    // The Setup Guide is for a Workspace of one's own: the demo never shows it, and a person's way of being asked is set on the Delivery settings (`setPreference`).
    "setup/ways-actions:saveAskMeBy",
    // A trial's example: the demo is no trial and has none.
    "home-actions:tryExample",
    "home-actions:removeExample",
    "home-actions:setHome",
    "pin-actions:pinDashboard",
    "pin-actions:reorderPinned",
    "pin-actions:unpinDashboard",
    "canvas-actions:canvasAdd",
    "canvas-actions:canvasExplain",
    "canvas-actions:canvasRemove",
    "canvas-actions:canvasSet",
  ],
  // The everyday work spec 0051's inventory recommends opening; each later ticket (8 to 11) moves its actions to `OPEN` or `LIMITED`. Ticket 11
  // leaves two of its own here on purpose: deleting a Metric and handing one over (the hand-over rewrites Shares and open Questions of
  // the seed's people and sends Notices; a deletion removes what dashboards of other visitors may show) wait for a decision of the owner.
  "not-yet": [
    // Made decks (spec 0069) are opened to a visit by a ticket of their own; until then the demo's are as read-only as the seed's.
    "made-deck-actions:clearMadeAnswers",
    "made-deck-actions:footerOfMadeDeck",
    "made-deck-actions:makeDeckFromDashboardForm",
    "made-deck-actions:makeSlidesAgain",
    "made-deck-actions:renameMadeDeck",
    "made-deck-actions:saveMadeSlides",
    "made-deck-actions:themeOfMadeDeck",
    "deck-workflow-template-actions:createWorkflowFromTemplate",
    "deck-workflow-template-actions:saveAsWorkflowTemplate",
    "metric-delete-actions:archiveInstead",
    "metric-delete-actions:deleteMetrics",
    "series-actions:handOverMetricTo",
    "series-actions:setAskNoteForMetrics",
    "submitter-actions:removeSubmitter",
    "value-note-actions:correctNote",
    "value-note-actions:deleteNoteForGood",
    "value-note-actions:removeNote",
    "value-note-actions:writeNote",
    "approval-hand-over-actions:handOverApproval",
    "workflow-actions:deleteWorkflow",
    "workflow-actions:duplicateWorkflow",
    "workflow-actions:saveWorkflow",
    "workflow-actions:setMetricWorkflow",
  ],
};

/** Server actions a visitor may use freely: they change rows of tables that are open (spec 0051, ticket 9: dashboards,
 * widgets, Versions, Themes, templates) but make no new kind of row beyond a Version. Each is checked by the budget
 * (`checkDemoBudget`) and its words by the text rules (`demo-visitor-words.ts`) in the web app's `attemptAsVisitor`, and
 * the database lets it through only for a demo visit. */
const OPEN: readonly string[] = [
  // Ticket 8: the work around a value.
  "actions:decideCorrection",
  "connector-actions:recordSimulatedTicketClose",
  "series-actions:askMeNow",
  "workflow-actions:approveValue",
  "workflow-actions:closeWorkflowPeriod",
  "workflow-actions:confirmOwnValue",
  "workflow-actions:correctOwnValue",
  "workflow-actions:decideHeldGroup",
  "workflow-actions:lockPeriod",
  "workflow-actions:sendValueBack",
  "workflow-actions:setAway",
  "workflow-actions:setStandIn",
  "canvas-actions:applyTemplate",
  "canvas-actions:deleteSavedWidget",
  "canvas-actions:removeWidget",
  "canvas-actions:saveDashboardText",
  "canvas-actions:saveLayout",
  "canvas-actions:updateWidget",
  // Ticket 10: a visitor's own decks and Snapshots (the seed's refuse, in the core and in the database).
  "deck-actions:deleteDeck",
  "snapshot-actions:deleteSnapshot",
  "snapshot-actions:editSnapshotWords",
  "snapshot-actions:showSnapshot",
  "template-actions:deleteTemplate",
  "template-actions:renameTemplate",
  "theme-actions:deleteTheme",
  "theme-actions:saveTheme",
  "theme-actions:setDashboardFontSet",
  "theme-actions:setDashboardTheme",
  "theme-actions:setDeckFontSet",
  "version-actions:nameVersion",
  // Ticket 11: Metrics (archive and restore of a visitor's own, their details and Sources), Targets and Projections removed, Tags,
  // Groups of a visitor's own, a made-up person's preferred channel, and the Threads' status and access requests decided.
  "actions:setActionStatus",
  "connector-actions:setPreference",
  "series-actions:archiveMetric",
  "series-actions:removeSeriesRows",
  "series-actions:restoreMetric",
  "series-actions:setMetricSources",
  "series-actions:updateMetricDetails",
  "tag-actions:deleteTag",
  "tag-actions:mergeTags",
  "tag-actions:removeTag",
  "tag-actions:renameTag",
  "team-actions:deleteGroup",
  "team-actions:renameGroup",
];

/** Server actions a visitor may use within a limit, by the limit's key (`demo-limits.ts`, the same kinds as `demo_limits`):
 * the ones that make rows of a kind that is capped. */
const LIMITED: Readonly<Record<string, readonly string[]>> = {
  // Ticket 8: `values` is the values' row cap (and their periods and a paste's rows); `workflow_run` the one run a minute in the whole demo.
  values: [
    "actions:recordSimulatedMessage",
    "actions:submitWebForm",
    "connector-actions:recordSimulatedPromptAnswer",
    "fill-in-actions:fillInForSubmitter",
    "home-waiting-actions:giveAllValues",
    "paste-actions:recordPaste",
    "series-actions:recordValue",
  ],
  workflow_run: [
    "connector-actions:askForMissingValues",
    "connector-actions:sendDueReminders",
    "workflow-actions:runWorkflowsNow",
  ],
  dashboards: [
    "canvas-actions:createDashboardNamed",
    "dashboard-template-actions:createFromDashboardTemplate",
  ],
  widgets_per_dashboard: [
    "canvas-actions:placeWidget",
    "version-actions:restoreVersion",
  ],
  saved_widgets: [
    "canvas-actions:saveToPool",
  ],
  decks: [
    "convert-actions:addSnapshotToDeck",
    "convert-actions:addToDeck",
    "convert-actions:makeDeck",
    "convert-actions:makeDeckFromSnapshot",
    "deck-workflow-template-actions:createDeckFromTemplate",
  ],
  snapshots: [
    "snapshot-actions:takeSnapshot",
  ],
  templates: [
    "dashboard-template-actions:saveAsDashboardTemplate",
    "deck-workflow-template-actions:saveAsDeckTemplate",
    "template-actions:saveTemplate",
  ],
  themes: [
    "theme-actions:addStandardTheme",
    "theme-actions:duplicateTheme",
  ],
  versions: [
    "version-actions:saveNamedVersion",
  ],
  // Ticket 11: `access_requests`.
  access_requests: [
    "access-actions:requestAccess",
  ],
  // Ticket 11: `open_actions`.
  open_actions: [
    "actions:createAction",
    "canvas-actions:assignInPlace",
  ],
  // Ticket 11: `metrics`.
  metrics: [
    "actions:createMetric",
  ],
  // Ticket 11: `derived_metrics`.
  derived_metrics: [
    "actions:createDerivedMetric",
  ],
  // Ticket 11: `thread_messages`.
  thread_messages: [
    "actions:replyToAction",
    "canvas-actions:markTaskDone",
    "home-waiting-actions:answerOnHome",
    "connector-actions:recordSimulatedReply",
    "workflow-actions:proposeValueCorrection",
  ],
  // Ticket 11: `shares`.
  shares: [
    "access-actions:decideAccess",
    "canvas-actions:setShare",
    "canvas-actions:setGroupShare",
  ],
  // Ticket 11: `series_rows`.
  series_rows: [
    "series-actions:saveSeriesRows",
  ],
  // Ticket 11: `tags`.
  tags: [
    "tag-actions:addTags",
  ],
  // Ticket 11: `groups`.
  groups: [
    "team-actions:createGroup",
  ],
  // Ticket 11: `group_members`.
  group_members: [
    "team-actions:setMember",
  ],
};

function build(): ReadonlyMap<string, DemoClass> {
  const all = new Map<string, DemoClass>();
  const put = (keys: readonly string[], c: DemoClass) => {
    for (const k of keys) {
      if (all.has(k)) throw new Error(`demo-changes.ts: "${k}" is classified twice.`);
      all.set(k, c);
    }
  };
  put(READS, { class: "reads" });
  put(OUTSIDE, { class: "outside" });
  put(OPEN, { class: "open" });
  for (const [limit, keys] of Object.entries(LIMITED)) put(keys, { class: "limited", limit });
  for (const [reason, keys] of Object.entries(BLOCKED)) put(keys, { class: "blocked", reason: reason as BlockedReason });
  return all;
}
const CLASSES = build();

/** Every server action the classification knows, by key; the walk's test compares it with the actions that exist. */
export function demoOperations(): string[] {
  return [...CLASSES.keys()].sort();
}

/** How the demo treats a server action, or null for one that is not classified (which a test fails on). */
export function demoClassOf(operation: string): DemoClass | null {
  return CLASSES.get(operation) ?? null;
}

/** Whether a visitor's change by this server action may go on: only where visitors may change the demo (the setting in
 * effect) and the action is `open` or `limited`. Anything unknown, blocked, or asked with the setting off is no. The
 * refusal point (`refuseInDemo`) asks it. */
export function demoAllows(operation: string, settings: Record<string, string | undefined> = settingsInEffectNow()): boolean {
  if (!demoChangesInEffect(settings)) return false;
  const c = CLASSES.get(operation);
  return c?.class === "open" || c?.class === "limited";
}
