// First Steps, "Set up your Workspace" (spec 0067; GLOSSARY: First Steps, Workspace, Trial Workspace, Workspace Export):
// the name, and what the browser says about the day and the money, changeable before anything is made.
import { AskToJoin } from "@/app/welcome/ask";
import { PhoneAwareLink } from "@/components/phone-menu";
import { useState } from "react";
import { unstable_rethrow } from "next/navigation";
import { firstName, FIRST_STEPS_NAME_FIELD, FIRST_STEPS_PATH } from "@ziffr/core/first-steps-screens";
import { COUNTRIES, CURRENCIES, currencyFor } from "@ziffr/core/workspace-profile";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { isActionError, UNEXPECTED } from "@/lib/action-error";
import { partnerWords } from "@/lib/partner-words";
import { makeWorkspace, saveAbout, saveAnswers } from "../actions";
import { countryName, currencyName, timeZones } from "../browser";
import { draftKey, keepAbout, toldAbout } from "../draft";
import { ScreenHeading } from "../parts";
import type { ScreenProps } from "./types";

function Select({ id, label, value, options, onChange }: { id: string; label: string; value: string; options: [string, string][]; onChange: (v: string) => void }) {
  return (
    <div className="min-w-0 space-y-1.5">
      <label htmlFor={id} className="block text-sm font-medium">{label}</label>
      <NativeSelect id={id} value={value} onChange={(e) => onChange(e.target.value)} className="h-11 w-full md:h-9">
        {options.map(([v, words]) => <option key={v} value={v}>{words}</option>)}
      </NativeSelect>
    </div>
  );
}

/** The Workspace's name, and the button that makes the Workspace or, after Change, saves the answers. */
export function WorkspaceScreen({ context, answers, update, about, leave }: ScreenProps) {
  const made = context.workspace;
  const first = firstName(about.name || context.personName);
  const [change, setChange] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const placement = made ? null : context.placement;
  // Only where there is a real choice does the person choose; one Organisation is joined, none starts a new one. The server checks it again.
  const [organisation, setOrganisation] = useState(() => placement?.kind === "pick" ? placement.preselected : placement?.kind === "one" ? placement.organisation.id : undefined);
  const { timeZone, currency, country, weekStart } = answers;
  const summary = [
    `Time zone: ${timeZone ?? "UTC"}`,
    `Currency: ${currency ? currencyName(currency) : "not set"}`,
    `Week starts on ${weekStart === 0 ? "Sunday" : "Monday"}`,
    `Country: ${country ? countryName(country) : "not set"}`,
  ];

  async function submit() {
    if (busy || !answers.name.trim()) return;
    setBusy(true);
    setError(null);
    try {
      let saved = true;
      if (made) {
        const r = await saveAnswers(made.id, answers);
        if (isActionError(r)) { setError(r.error); setBusy(false); return; }
      } else {
        const r = await makeWorkspace(answers, organisation, context.partnerCode ?? undefined);
        if (isActionError(r)) { setError(r.error); setBusy(false); return; }
        // About you is saved now that there is a Workspace to hold the Business Function and Industry; a failure is said, not fatal.
        // The company was asked only where this starts a new Organisation.
        const told = { ...toldAbout(about), company: placement?.kind === "new" ? about.company : "" };
        const a = await saveAbout(r.workspaceId, told);
        saved = r.saved && !isActionError(a);
        // Kept for the new Workspace's About you, so a company name that did not save is not typed again.
        if (isActionError(a) && told.company) keepAbout(draftKey(context.personId, r.workspaceId), told);
      }
      // A full load: the server now has the answers, and the app around this page belongs to the new Workspace.
      const then = !made || made.resume === "start" ? "first" : made.resume === "finished" ? "done" : made.resume;
      leave(`${FIRST_STEPS_PATH}?step=${then}${saved ? "" : "&unsaved=1"}`);
    } catch (e) {
      unstable_rethrow(e);
      setError(UNEXPECTED);
      setBusy(false);
    }
  }

  return (
    <>
    {/* Outside the form: its buttons must not create a Workspace. */}
    {!made && context.joinable.length > 0 && <AskToJoin workspaces={context.joinable} />}
    <form onSubmit={(e) => { e.preventDefault(); void submit(); }}>
      <ScreenHeading title={made ? "Your Workspace" : first ? `Now your Workspace, ${first}.` : "Now your Workspace."}>Your Workspace keeps everything together: Metrics, Dashboards, Workflows, Decks and who may see what. You can have more than one, for example one per company or team.</ScreenHeading>
      <ul aria-label="What a Workspace holds" className="mb-4 flex flex-wrap gap-2">
        {["Metrics", "Dashboards", "Workflows", "Decks", "Access"].map((x) => <li key={x} className="rounded-full border border-border px-3 py-1 text-sm">{x}</li>)}
      </ul>
      <div className="space-y-1.5">
        <label htmlFor="fs-name" className="block text-sm font-medium">Workspace name</label>
        <Input id="fs-name" name="name" value={answers.name} maxLength={FIRST_STEPS_NAME_FIELD} autoComplete="organization" className="h-11 md:h-9" placeholder="Company or team name" onChange={(e) => update({ name: e.target.value })} />
      </div>
      <div className="mt-4 flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <ul className="min-w-0 flex-1 basis-48 text-sm text-muted-foreground">
          {summary.map((line) => <li key={line} className="break-words">{line}</li>)}
        </ul>
        <Button type="button" variant="outline" className="h-11 md:h-9" aria-expanded={change} aria-controls="fs-day" onClick={() => setChange(!change)}>{change ? "Done" : "Change"}</Button>
      </div>
      <div id="fs-day" className={change ? "mt-3 grid gap-3 sm:grid-cols-2" : undefined}>
        {change && (
          <>
            <Select id="fs-zone" label="Time zone" value={timeZone ?? "UTC"} options={timeZones(timeZone).map((z) => [z, z])} onChange={(v) => update({ timeZone: v })} />
            <Select id="fs-currency" label="Currency" value={currency ?? ""} options={[["", "Not set"], ...CURRENCIES.map((c): [string, string] => [c, currencyName(c)])]} onChange={(v) => update({ currency: v || null })} />
            <Select id="fs-week" label="First day of the week" value={String(weekStart ?? 1)} options={[["1", "Monday"], ["0", "Sunday"]]} onChange={(v) => update({ weekStart: v === "0" ? 0 : 1 })} />
            <Select
              id="fs-country" label="Country" value={country ?? ""}
              options={[["", "Not set"], ...COUNTRIES.map((c): [string, string] => [c, countryName(c)]).sort((a, b) => a[1].localeCompare(b[1]))]}
              // A new country proposes its currency.
              onChange={(v) => { const proposed = v ? currencyFor(v) : null; update({ country: v || null, ...(proposed ? { currency: proposed } : {}) }); }}
            />
          </>
        )}
      </div>
      {placement?.kind === "new" && <p className="mt-4 break-words text-sm">This starts a new Organisation for you, called {placement.name}. You can rename it in Settings.</p>}
      {placement?.kind === "one" && <p className="mt-4 break-words text-sm">In {placement.organisation.name}.</p>}
      {placement?.kind === "pick" && (
        <div className="mt-4">
          <Select
            id="fs-organisation" label="Which Organisation?" value={organisation ?? placement.preselected}
            options={placement.organisations.map((o): [string, string] => [o.id, o.name])}
            onChange={setOrganisation}
          />
        </div>
      )}
      {!made && context.partnerCode && <p className="mt-4 break-words text-sm">{partnerWords(context.partnerCode)}</p>}
      {/* Only why no Workspace can be made: the trial is told on the last screen. */}
      {!made && context.offer?.refused && context.offer.words && <p className="mt-4 text-sm">{context.offer.words}</p>}
      <p role="alert" className="mt-4 text-sm text-destructive empty:mt-0">{error}</p>
      <Button type="submit" className="mt-4 h-11 w-full md:h-10" disabled={busy || !answers.name.trim()}>
        {made ? (busy ? "Saving…" : "Save") : busy ? "Creating…" : "Create Workspace"}
      </Button>
      {!made && context.importOffered && (
        <p className="mt-4 text-center text-sm">
          {/* A plain link: leaving First Steps loads the page anew, with its own frame. */}
          <PhoneAwareLink full href="/welcome/import" className="inline-flex min-h-11 items-center underline underline-offset-4">Coming from another Ziffr? Start from a Workspace Export</PhoneAwareLink>
        </p>
      )}
    </form>
    </>
  );
}
