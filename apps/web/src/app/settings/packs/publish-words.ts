// What a state of publishing means for the creator and what to do next (spec 0073, ticket 9; GLOSSARY: Pack Draft,
// Hand-over). Pure words: what the Marketplace itself said is shown apart, as plain text.
import type { PackDraftStatus } from "@ziffr/core/pack-draft-status";

type State = PackDraftStatus["state"];

/** On the "Publish" step: where the last Hand-over stands and what the creator does now. */
export const WHAT_NOW: Record<State, string> = {
  "waiting-for-person": "The Marketplace has your file and waits for you. Open the window again with the button below and finish there.",
  "waiting-for-signer": "Nothing to do. You confirmed it, and it is listed once the Marketplace has signed it.",
  "waiting-for-release": "Release it on GitHub. Then come back here.",
  held: "Nothing to do now. It is held for a person and not listed yet. The Marketplace mailed you what you can change; you can also change the draft and publish again.",
  refused: "Nothing was published. Fix what is listed in your draft, then publish again.",
  published: "It is live. To publish a newer version, change the draft and publish again.",
  withdrawn: "It is no longer listed. To publish a new version, change the draft and publish again.",
  expired: "Nothing was published. Open the window again with the button below.",
};

/** The words on the button that opens the publishing tab. */
export const publishButton = (state: State | undefined) =>
  state === "waiting-for-person" || state === "expired" ? "Open the publishing tab again" : state === "published" || state === "withdrawn" ? "Open the publishing tab for a new version" : "Open the publishing tab";

/** How far the tab of a Hand-over has come: `kept` once the Marketplace's answer is kept on the server. */
export type SendAt = "ready" | "preparing" | "open" | "closed" | "kept";

/** What the tab of a Hand-over says happened, and whether it offers its button (again). */
export type SendSays = { title: string | null; text: string | null; button: boolean };

const KEEP = "Keep this tab open until it says here what happened.";

/** What the tab says: from how far it came, whether the window is gone and where the Marketplace says the file is. */
export function sendSays(at: SendAt, windowClosed: boolean, state: State | null): SendSays {
  if (at === "ready" || at === "preparing") return { title: null, text: null, button: true };
  if (at === "open") return { title: "Waiting for the Marketplace to take your file", text: `If its window says the file was not taken, nothing was handed over: close that window, put right what it names in your first tab, then open the window again. ${KEEP}`, button: true };
  if (at === "closed") return { title: "Window closed: nothing was handed over", text: "It closed before the Marketplace took the file. If it showed a problem, put that right first. Then open the window again.", button: true };
  switch (state) {
    case null: return { title: "The Marketplace has your file", text: windowClosed ? "The window is closed." : `Finish in its window. ${KEEP}`, button: windowClosed };
    case "waiting-for-person":
      return windowClosed
        ? { title: "Window closed: nothing is confirmed yet", text: "If you pressed Publish there, wait here a moment: this updates by itself. If not, open the window again and finish there.", button: true }
        : { title: "Your file arrived. Now finish in the Marketplace window", text: KEEP, button: false };
    case "waiting-for-signer": return { title: "Confirmed: waiting to be listed", text: "Nothing more to do. The Marketplace signs it and then lists it. You can close this tab; My Starter Kits shows when it is live.", button: false };
    case "waiting-for-release": return { title: "Confirmed: one more step", text: "Release it on GitHub, as said below. Then you can close this tab.", button: false };
    case "published": return { title: "Published", text: "Your Starter Kit is live on the Marketplace. You can close this tab and the Marketplace window.", button: false };
    case "held": return { title: "Held for a person: not listed yet", text: "Nothing more to do now. The Marketplace mailed you what you can change. You can close this tab; My Starter Kits shows when this changes.", button: false };
    case "refused": return { title: "Refused: nothing was published", text: "Fix what is listed below in your draft, then publish again from step 5.", button: false };
    case "withdrawn": return { title: "Withdrawn", text: "It is not listed. You can close this tab.", button: false };
    case "expired": return { title: "Not confirmed in time: nothing was published", text: "Open the window again and finish there.", button: true };
  }
}
