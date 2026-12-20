"use client";
// Workspace → Connections → Who gets what (GLOSSARY: Delivery Preference): which Connection each person gets each kind of
// message on, and the team default. Everyone chooses for themselves; Owners and Admins set the team default.
import { isActionError } from "@/lib/action-error";
import { useTransition } from "react";
import { toast } from "sonner";
import { setPreference } from "@/app/connector-actions";
import { CONNECTORS, CHOOSABLE_CONNECTOR_IDS, type ConnectorId, type PreferenceKind } from "@ziffr/core/connectors/index";
import type { Profile } from "@ziffr/core/types";
import { PromptWays } from "./prompt-ways";
import { NativeSelect } from "@/components/ui/native-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export type PrefRow = { user_id: string | null; kind: PreferenceKind; connector: ConnectorId };

const KINDS: { id: PreferenceKind; label: string }[] = [
  { id: "question", label: "Questions" },
  { id: "task", label: "Tasks" },
  { id: "reminder", label: "Prompts and reminders" },
  { id: "update", label: "Replies and updates" },
];

/** The table of who gets what, where. */
export function Preferences({ viewer, isOwner, people, prefs, offerTeams, whatsApp }: { offerTeams: boolean; /** Whether WhatsApp is a choice for the team default and for the viewer own row. */ whatsApp: { team: boolean; mine: boolean }; viewer: string; isOwner: boolean; people: Profile[]; prefs: PrefRow[] }) {
  const [pending, start] = useTransition();
  const pref = (user: string | null, kind: PreferenceKind) => prefs.find((p) => p.user_id === user && p.kind === kind)?.connector ?? null;
  // Prompts go by every way in a person's list, in order (prefs arrive in their order).
  const list = (user: string | null, kind: PreferenceKind) => prefs.filter((p) => p.user_id === user && p.kind === kind).map((p) => p.connector);
  const save = (user: string | null, kind: PreferenceKind, next: ConnectorId | ConnectorId[] | null) => start(async () => { const r = await setPreference(user, kind, next); if (isActionError(r)) toast.error("Not saved", { description: r.error }); });
  return (
  <section aria-labelledby="p-h">
    <h2 id="p-h" className="text-[length:var(--text-lg)]">Who gets what, where</h2>
    <p className="mt-1 mb-3 max-w-prose text-sm text-muted-foreground">Everyone chooses how Ziffr reaches them; the team default covers the rest. A request for a value can go up to three ways at once, such as Slack and email: the first answer counts, and reminders go the first way only. Replies stay where a question or task started. Whoever asks can pick another way for one message.</p>
    <div className="overflow-x-auto">
      {/* On a phone each person is a card, with a labelled choice under their name for each kind of message. */}
      <Table className="w-full text-sm max-sm:block sm:min-w-[40rem]">
        <TableHeader className="whitespace-normal max-sm:sr-only">
          <TableRow className="text-left text-xs text-muted-foreground">
            <TableHead className="whitespace-normal py-2 pr-3 font-medium">Person</TableHead>
            {KINDS.map((k) => <TableHead key={k.id} className="whitespace-normal py-2 pr-3 font-medium">{k.label}</TableHead>)}
          </TableRow>
        </TableHeader>
        <TableBody className="max-sm:block">
          {[{ id: null as string | null, label: "Team default", can: isOwner }, ...people.filter((p) => !p.contact).map((p) => ({ id: p.id as string | null, label: p.name, can: p.id === viewer }))].map((row) => (
            <TableRow key={row.id ?? "team"} className="border-t border-border max-sm:block max-sm:py-2">
              <TableHead scope="row" className="whitespace-normal py-2 pr-3 text-left font-medium max-sm:block max-sm:pb-0">{row.label}{row.id === viewer && <span className="font-normal text-muted-foreground">, you</span>}</TableHead>
              {KINDS.map((k) => (
                <TableCell key={k.id} className="whitespace-normal py-2 pr-3 max-sm:block max-sm:pr-0 max-sm:pb-0">
                  <span aria-hidden className="mb-1 block text-xs text-muted-foreground sm:hidden">{k.label}</span>
                  {k.id === "reminder" ? (
                    <PromptWays offerTeams={offerTeams} offerWhatsApp={row.id === null ? whatsApp.team : row.id === viewer && whatsApp.mine} list={list(row.id, k.id)} teamDefault={list(null, k.id)} team={row.id === null} disabled={!row.can || pending} label={`${k.label} for ${row.label}`} onChange={(next) => save(row.id, k.id, next)} />
                  ) : (
                  <NativeSelect
                    className="w-full"
                    aria-label={`${k.label} for ${row.label}`}
                    disabled={!row.can || pending}
                    value={pref(row.id, k.id) ?? ""}
                    onChange={(e) => save(row.id, k.id, (e.target.value || null) as ConnectorId | null)}
                  >
                    {row.id !== null && <option value="">Team default ({CONNECTORS[pref(null, k.id) ?? "email"].label})</option>}
                    {CHOOSABLE_CONNECTOR_IDS.filter((c) => c !== "teams" || offerTeams || pref(row.id, k.id) === c).map((c) => <option key={c} value={c}>{CONNECTORS[c].label}</option>)}
                  </NativeSelect>
                  )}
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  </section>
  );
}
