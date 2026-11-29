// What publishing a Pack Draft takes and what happens, in order (spec 0073, ticket 9; GLOSSARY: Hand-over,
// Marketplace). The same words on the "Publish" step and in the tab the draft is handed over from.

/** What to have at hand before starting. */
export const HAVE_READY = "Have ready: your email inbox and your phone with an authenticator app, about 3 minutes.";

/** The steps from the button to the listed Pack. */
export function PublishSteps() {
  return (
    <section aria-labelledby="what-happens">
      <h3 id="what-happens" className="font-medium">What will happen</h3>
      <ol className="mt-1 list-decimal space-y-1 pl-5">
        <li>A new Ziffr tab opens. Press its one button.</li>
        <li>A small Marketplace window opens, with what arrived.</li>
        <li>There, enter your email address and then the code mailed to you. Signed in already, you skip this.</li>
        <li>The first time only: choose your publisher name, set up your authenticator app and keep the backup codes.</li>
        <li>Tick that you may publish it, enter the code from your authenticator app and press Publish.</li>
      </ol>
    </section>
  );
}
