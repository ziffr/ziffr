"use client";
// The workspace's name and its Workspace Profile, shown as "About your business" (spec 0006, tickets #96 and #97; spec
// 0052; GLOSSARY: Workspace Profile). The lists come from the core, which checks every value again on the server.
import { shown, unwrap } from "@/lib/action-error";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { SettingsSection } from "@/components/page-templates";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { PrivacyStatement } from "@/components/privacy-statement";
import { renameWorkspace, setWorkspaceProfile } from "@/app/settings-actions";
import {
  currencyFor, EMPLOYEE_BANDS, INDUSTRIES, INDUSTRY_LABEL, REVENUE_BANDS, REVENUE_LABEL, SEGMENTS, SEGMENT_LABEL,
  type WorkspaceProfile,
} from "@ziffr/core/workspace-profile";

const save = async (f: () => Promise<unknown>) => {
  try { unwrap(await f()); toast.success("Saved"); } catch (err) { toast.error("Not saved", { description: shown(err) }); }
};

/** The workspace's name, with a form for Owners and Admins. */
export function WorkspaceNameForm({ name, canEdit }: { name: string; canEdit: boolean }) {
  const [pending, start] = useTransition();
  const [n, setN] = useState(name);
  return canEdit ? (
    <form onSubmit={(e) => { e.preventDefault(); start(() => save(() => renameWorkspace(n))); }}>
      <SettingsSection title="Name" footer={<Button type="submit" disabled={pending || !n.trim() || n.trim() === name}>Save</Button>}>
        <Field>
          <FieldLabel htmlFor="workspace-name">Workspace name</FieldLabel>
          <Input id="workspace-name" value={n} onChange={(e) => setN(e.target.value)} maxLength={80} />
        </Field>
      </SettingsSection>
    </form>
  ) : (
    <SettingsSection title="Name"><p className="text-sm">{name}</p></SettingsSection>
  );
}

/** A code from a list with the name it is shown by. */
export type Named = { code: string; name: string };

/** The Workspace Profile: what kind of business this is, picked from fixed lists. Country and currency names come
 * from the server, so the page the server draws and the one the browser takes over list them in the same order. */
export function WorkspaceProfileForm({ profile, canEdit, countries, currencies }: { profile: WorkspaceProfile; canEdit: boolean; countries: Named[]; currencies: Named[] }) {
  const [pending, start] = useTransition();
  const [p, setP] = useState(profile);
  const set = (k: keyof WorkspaceProfile, v: string) => setP((old) => {
    const next = { ...old, [k]: v || null } as WorkspaceProfile;
    // A new country proposes its own currency while none was picked, or the old one was the old country's.
    if (k === "country" && v && (!old.currency || old.currency === (old.country && currencyFor(old.country)))) next.currency = currencyFor(v);
    return next;
  });
  const changed = (Object.keys(p) as (keyof WorkspaceProfile)[]).some((k) => p[k] !== profile[k]);
  const select = (k: keyof WorkspaceProfile, label: string, options: { v: string; label: string }[], hint?: string) => (
    <Field>
      <FieldLabel htmlFor={`profile-${k}`}>{label}</FieldLabel>
      {hint && <FieldDescription>{hint}</FieldDescription>}
      <NativeSelect id={`profile-${k}`} value={p[k] ?? ""} disabled={!canEdit || pending} onChange={(e) => set(k, e.target.value)} className="w-full">
        <option value="">Not set</option>
        {options.map((o) => <option key={o.v} value={o.v}>{o.label}</option>)}
      </NativeSelect>
    </Field>
  );
  return (
    <form onSubmit={(e) => { e.preventDefault(); start(() => save(() => setWorkspaceProfile(p))); }}>
      <SettingsSection
        title="About your business"
        description="Your Workspace Profile: what kind of business this is, so Ziffr can suggest the Metrics and Starter Kits such teams use. Teams within the workspace are Groups, on Members and Groups."
        footer={canEdit ? <Button type="submit" disabled={pending || !changed}>Save</Button> : undefined}
      >
        <PrivacyStatement className="text-sm text-muted-foreground" />
        <div className="grid gap-4 sm:grid-cols-2">
          {select("industry", "Industry", INDUSTRIES.map((v) => ({ v, label: INDUSTRY_LABEL[v] })))}
          {select("segment", "Customers", SEGMENTS.map((v) => ({ v, label: SEGMENT_LABEL[v] })))}
          {select("country", "Country", countries.map(({ code, name }) => ({ v: code, label: name })))}
          {select("currency", "Currency", currencies.map(({ code, name }) => ({ v: code, label: `${code}, ${name}` })))}
          {select("employeeBand", "People", EMPLOYEE_BANDS.map((v) => ({ v, label: v === "1000+" ? "More than 1,000" : `${v.replace("-", " to ")}` })))}
          {select("revenueBand", "Revenue a year", REVENUE_BANDS.map((v) => ({ v, label: `${REVENUE_LABEL[v]}${p.currency ? ` ${p.currency}` : ""}` })), p.currency ? undefined : "In the workspace currency")}
        </div>
      </SettingsSection>
    </form>
  );
}
