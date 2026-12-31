// First Steps, "About you" (spec 0151; GLOSSARY: First Steps, Business Function, Organisation, Workspace Profile): name,
// what the person does, the company and its industry. Before the Workspace exists the answers are kept in this browser
// and saved when it is made; after that they are saved at once.
import { useState } from "react";
import { unstable_rethrow } from "next/navigation";
import { firstName, FIRST_STEPS_NAME_FIELD } from "@ziffr/core/first-steps-screens";
import { Button } from "@/components/ui/button";
import { isActionError, UNEXPECTED } from "@/lib/action-error";
import { AboutFields } from "../about-fields";
import { saveAbout } from "../actions";
import { toldAbout } from "../draft";
import { ScreenHeading } from "../parts";
import type { ScreenProps } from "./types";

/** The About you questions. */
export function AboutScreen({ context, answers, update, about, updateAbout, go, leave }: ScreenProps) {
  const made = context.workspace;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const hello = firstName(about.name);
  // The company names a new Organisation only: an existing one is not this person's to rename here. Once the Workspace
  // exists it stays asked until the new Organisation has a name of its own.
  const askCompany = made ? Boolean(context.clean?.askCompany) : context.placement?.kind === "new";

  async function submit() {
    if (busy || !about.name.trim()) return;
    if (!made) {
      // The company is the likeliest name for the Workspace; a name already typed stays.
      if (!answers.name && askCompany && about.company.trim()) update({ name: about.company.trim().slice(0, FIRST_STEPS_NAME_FIELD) });
      return go("workspace");
    }
    setBusy(true);
    setError(null);
    try {
      // A company typed earlier is not sent where the field is not shown.
      const r = await saveAbout(made.id, { ...toldAbout(about), company: askCompany ? about.company : "" });
      if (isActionError(r)) { setError(r.error); setBusy(false); return; }
      // A full load: the server reads the new answers.
      leave(window.location.pathname);
    } catch (e) {
      unstable_rethrow(e);
      setError(UNEXPECTED);
      setBusy(false);
    }
  }

  return (
    <form onSubmit={(e) => { e.preventDefault(); void submit(); }}>
      <ScreenHeading title={hello ? `Nice to meet you, ${hello}.` : "Tell us about you."}>Ziffr uses this to suggest numbers that fit you. You can change it later.</ScreenHeading>
      <AboutFields
        name={about.name} onName={about.named ? undefined : (name) => updateAbout({ name })}
        area={{ value: about.area, onChange: (area) => updateAbout({ area }) }}
        company={askCompany ? { value: about.company, onChange: (company) => updateAbout({ company }) } : undefined}
        industry={{ value: about.industry, onChange: (industry) => updateAbout({ industry }) }}
      />
      <p role="alert" className="mt-4 text-sm text-destructive empty:mt-0">{error}</p>
      <Button type="submit" className="mt-4 h-11 w-full md:h-10" disabled={busy || !about.name.trim()}>{busy ? "Saving…" : made ? "Save" : "Next"}</Button>
    </form>
  );
}
