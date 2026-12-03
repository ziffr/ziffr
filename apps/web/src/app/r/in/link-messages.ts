// The words of a Recipient's sign-in link that did not sign in (spec 0081, GLOSSARY: Recipient). One place, so each case has its
// own title and the tests can check them. None of them says whether an address is known: the cases are about the link and this browser.

/** Why a link did not sign in: opened elsewhere than where it was asked for, already used, past its time, or not a link at all. */
export type LinkFailure = "other-browser" | "used" | "expired" | "gone";

/** The title and the sentence under it for one failure. */
export function linkMessage(why: LinkFailure): { title: string; body: string } {
  if (why === "other-browser") return { title: "This link does not work in this browser", body: "Open it in the browser where you asked for it (copy the link there), or ask for a new link here." };
  if (why === "used") return { title: "This link was already used", body: "Links work once. Ask for a new one." };
  if (why === "expired") return { title: "This link has expired", body: "Links work for 30 minutes. Ask for a new one." };
  return { title: "This link no longer works", body: "Links work once, for 30 minutes, in the browser that asked for them. Ask for a new one." };
}
