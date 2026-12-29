// License (spec 0087 ticket 3; GLOSSARY: License, Installation ID, Installation Admin): this Installation's ID, the License it holds
// (what it gives, until when, its number), the last refusal in plain words, and where to upload a new one. Installation Admins only.
// While licensing is not enforced a License changes nothing, and the page says so. Nothing in the file is shown but values and dates.
import { LICENSE_REFUSALS } from "@ziffr/core/license-format";
import { licenseStatus } from "@ziffr/core/license";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { STALE_SIGN_IN_WORDS } from "@ziffr/core/installation-admins";
import { panelPageActor } from "@/lib/installation";
import { PanelShell } from "../panel-nav";
import { uploadLicense } from "../../installation-license-actions";

const OUTCOMES: Record<string, string> = {
  installed: "The License is installed.",
  renewed: "The License is renewed.",
  unchanged: "That is the License this Ziffr already has. Nothing changed.",
  empty: "Choose a License file or paste its text first.",
  failed: "That did not work. Try again.",
  stale: STALE_SIGN_IN_WORDS,
};
const show = (v: boolean | number) => (typeof v === "boolean" ? (v ? "On" : "Off") : v === -1 ? "No limit" : v.toLocaleString("en-US"));
const date = (iso: string | null) => (iso ? iso.slice(0, 10) : "");
const STATE: Record<string, string> = { none: "No License", live: "Valid", grace: "Ended, still counting for a few days", ended: "Ended" };
const has = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k);

export default async function LicensePage({ searchParams }: { searchParams: Promise<{ r?: string }> }) {
  const actor = await panelPageActor("/installation/license");
  const [status, { r }] = await Promise.all([licenseStatus(actor), searchParams]);
  // Only a fixed word is ever shown for the answer in the address, never the text itself.
  const refused = typeof r === "string" && has(LICENSE_REFUSALS, r);
  const said = typeof r === "string" ? (has(OUTCOMES, r) ? OUTCOMES[r] : refused ? LICENSE_REFUSALS[r as keyof typeof LICENSE_REFUSALS] : null) : null;
  return (
    <PanelShell current="license" title="License" sub="The License this Ziffr holds, and this Installation's ID. Only Installation Admins see this page.">
      {said && <p role="status" className={`mb-4 layout-reading rounded-[var(--radius-card)] border p-3 text-sm ${refused ? "border-destructive" : "border-border"}`}>{said}</p>}
      <section className="mb-6 layout-reading space-y-2 text-sm">
        <h2 className="font-medium">Installation ID</h2>
        <p className="break-all"><code>{status.installationId}</code></p>
        <p className="text-muted-foreground">A License names this ID and no person, company or address. A restore of the database keeps it.</p>
      </section>
      <section className="mb-6 layout-reading space-y-2 text-sm">
        <h2 className="font-medium">{status.hosted ? "Operator License" : "License"}</h2>
        {!status.enforced && <p className="text-muted-foreground">In this version a License changes nothing yet: every feature stays on.</p>}
        <p>{STATE[status.state]}{status.unreadable ? ". A stored License can no longer be read by this version of Ziffr." : ""}</p>
        {status.state !== "none" && (
          <ul className="space-y-1">
            <li>Number: {status.serial}</li>
            <li>For: {status.kind === "operator" ? "the operator of this Ziffr" : "this Installation"}</li>
            {status.coversUpTo ? (
              <li>Covers Ziffr releases up to {status.coversUpTo}. It does not end.</li>
            ) : (
              <li>Ends: {date(status.endsAt)}, still counts until {date(status.graceEndsAt)}</li>
            )}
            {status.catalogue !== null && <li>Catalogue version: {status.catalogue}</li>}
            {status.packs > 0 && <li>Starter Kits: {status.packs}</li>}
          </ul>
        )}
        {status.buildNewerThanLicense && (
          <p>This version of Ziffr is newer than this License covers. Renew or upgrade to use the paid features of newer releases.</p>
        )}
        {status.grants.length > 0 && (
          <ul className="space-y-1 break-words">
            {status.grants.map((g) => (
              <li key={g.key}><code>{g.key}</code>: {show(g.value)} ({g.entry}){g.fromNewerZiffr ? ", from a newer Ziffr" : ""}</li>
            ))}
          </ul>
        )}
      </section>
      {status.lastRefusal && (
        <section className="mb-6 layout-reading space-y-1 text-sm">
          <h2 className="font-medium">Last file refused</h2>
          <p>{status.lastRefusal.words} <span className="text-muted-foreground">({date(status.lastRefusal.at)})</span></p>
        </section>
      )}
      <section className="layout-reading space-y-3 text-sm">
        <h2 className="font-medium">Upload a License</h2>
        <form action={uploadLicense} className="space-y-3">
          <label className="block space-y-1">
            <span>License file</span>
            <input type="file" name="file" accept=".ziffr-license,text/plain" className="block min-h-11 w-full text-base" />
          </label>
          <label className="block space-y-1">
            <span>Or paste its text</span>
            <Textarea name="text" rows={4} maxLength={8192} spellCheck={false} className="font-mono" />
          </label>
          <Button type="submit" variant="outline" className="min-h-11">Install</Button>
        </form>
      </section>
    </PanelShell>
  );
}
