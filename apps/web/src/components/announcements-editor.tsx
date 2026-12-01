"use client";
// GLOSSARY: Announcement, Installation Admin, Workspace Role. The Announcements section of the Installation settings page
// and of the Workspace settings page (spec 0054): the list, and a side panel (docs/guides/side-panel.md) to add or change
// one, with a preview of the line as the shell shows it. The Installation's has two more fields (who it is shown to, and
// the sign-in page); the Workspace's has none. Deleting asks first, in a small confirmation. The server checks who may
// and every field again; this only shows what the core's refusals say. Times are typed and shown in the browser's time zone.
import { useEffect, useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { AnnouncementWords } from "@/components/announcement-line";
import { useConfirm } from "@/components/confirm-dialog";
import { useSlideOver } from "@/components/slide-over-host";
import { ANNOUNCEMENT_LABEL_MAX, ANNOUNCEMENT_TEXT_MAX, ANNOUNCEMENT_URL_MAX, type AnnouncementAudience, type AnnouncementLevel, type WorkspaceAnnouncementFields } from "@ziffr/core/announcement-rules";
import { RelativeTime } from "@/components/relative-time";
import { fromLocalInput, STATE_WORDS, toLocalInput, windowWords } from "./announcement-form";

type Result = { error: string } | { ok: true; message?: string };

/** One row of the list: the fields every Announcement has, and for an Installation's also who it is shown to and whether
 * the sign-in page shows it. */
export type AnnouncementRow = WorkspaceAnnouncementFields & {
  id: string; state: "off" | "scheduled" | "running" | "ended"; updatedAt: string; updatedByName: string | null;
  audience?: AnnouncementAudience; public?: boolean;
};

/** What the section needs to know of where it is: how many can be on, whether it is the Installation's, the words that
 * say what it is for, and the server actions to call. */
export type AnnouncementsKind = {
  activeMax: number;
  installation: boolean;
  intro: string;
  create: (input: unknown) => Promise<Result>;
  update: (id: string, input: unknown) => Promise<Result>;
  setActive: (id: string, active: boolean) => Promise<Result>;
  remove: (id: string) => Promise<Result>;
};

/** The browser's time zone, known only after the first draw (the server draws in UTC), so page and server agree. */
function useZone(): string {
  const [zone, setZone] = useState("UTC");
  useEffect(() => { setZone(Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"); }, []);
  return zone;
}

const short = (text: string) => ([...text].length > 40 ? `${[...text].slice(0, 40).join("")}…` : text);

/** The section: what an Announcement is, the list with its actions, and the Add button. */
export function AnnouncementsSection({ rows, kind }: { rows: AnnouncementRow[]; kind: AnnouncementsKind }) {
  const panel = useSlideOver();
  const router = useRouter();
  const zone = useZone();
  const { confirm, dialog } = useConfirm();
  const [pending, start] = useTransition();
  const on = rows.filter((r) => r.state === "running" || r.state === "scheduled").length;

  const run = (p: Promise<Result>) => start(async () => {
    const r = await p;
    if ("error" in r) toast.error("Not done", { description: r.error });
    else { toast.success(r.message ?? "Done."); router.refresh(); }
  });
  const openForm = (row?: AnnouncementRow) => panel.open({
    title: row ? "Change the Announcement" : "Add an Announcement",
    description: "One plain line, shown above every screen.",
    content: <AnnouncementForm row={row} kind={kind} />,
  });

  return (
    <section id="announcements" aria-labelledby="announcements-heading" className="scroll-mt-20 space-y-3">
      <h2 id="announcements-heading" className="text-lg font-medium">Announcements</h2>
      <p className="max-w-[62ch] text-sm text-muted-foreground">{kind.intro} Each person can dismiss it for their visit, unless you make it one that stays. Several that are on show one after the other, a warning first. At most {kind.activeMax} can be on at once ({on} now).</p>
      <div><Button type="button" onClick={() => openForm()}>Add an Announcement</Button></div>
      {rows.length ? (
        <Card className="gap-0 py-0">
          <Table className={kind.installation ? "min-w-[44rem]" : "min-w-[34rem]"}>
            <TableCaption className="sr-only">Announcements, a warning first. Times are in {zone}.</TableCaption>
            <TableHeader>
              <TableRow>
                <TableHead scope="col" className="px-3 py-2 text-xs whitespace-normal">Words</TableHead>
                <TableHead scope="col" className="px-3 py-2 text-xs whitespace-normal">Level</TableHead>
                {kind.installation && <TableHead scope="col" className="px-3 py-2 text-xs whitespace-normal">Shown to</TableHead>}
                {kind.installation && <TableHead scope="col" className="px-3 py-2 text-xs whitespace-normal">On the sign-in page</TableHead>}
                <TableHead scope="col" className="px-3 py-2 text-xs whitespace-normal">Window ({zone})</TableHead>
                <TableHead scope="col" className="px-3 py-2 text-xs whitespace-normal">Status</TableHead>
                <TableHead scope="col" className="px-3 py-2 text-xs whitespace-normal"><span className="sr-only">Actions</span></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={r.id}>
                  <TableCell className="max-w-[22rem] px-3 py-2 align-top whitespace-normal">
                    <span className="break-words">{r.text}</span>
                    {r.link && <span className="block text-xs text-muted-foreground">Link: {r.link.label}</span>}
                    {!r.dismissible && <span className="block text-xs text-muted-foreground">Cannot be dismissed</span>}
                    <span className="block text-xs text-muted-foreground">{r.updatedByName ? `Last changed by ${r.updatedByName}, ` : "Changed "}<RelativeTime at={r.updatedAt} /></span>
                  </TableCell>
                  <TableCell className="px-3 py-2 align-top whitespace-normal">{r.level === "warning" ? "Warning" : "Info"}</TableCell>
                  {kind.installation && <TableCell className="px-3 py-2 align-top whitespace-normal">{r.audience === "demo" ? "The demo only" : "Everyone"}</TableCell>}
                  {kind.installation && <TableCell className="px-3 py-2 align-top whitespace-normal">{r.public ? "Yes" : "No"}</TableCell>}
                  <TableCell className="px-3 py-2 align-top whitespace-normal">{windowWords(r.startsAt, r.endsAt, zone)}</TableCell>
                  <TableCell className="px-3 py-2 align-top whitespace-normal"><Badge variant={r.state === "running" ? "good" : "outline"}>{STATE_WORDS[r.state]}</Badge></TableCell>
                  <TableCell className="px-3 py-2 align-top whitespace-normal">
                    <div className="flex flex-wrap justify-end gap-1">
                      <Button type="button" size="sm" variant="outline" aria-label={`Change: ${short(r.text)}`} onClick={() => openForm(r)}>Change</Button>
                      {r.state !== "ended" && (
                        <Button type="button" size="sm" variant="outline" disabled={pending} aria-label={`${r.state === "off" ? "Switch on" : "Switch off"}: ${short(r.text)}`}
                          onClick={() => run(kind.setActive(r.id, r.state === "off"))}>{r.state === "off" ? "Switch on" : "Switch off"}</Button>
                      )}
                      <Button type="button" size="sm" variant="outline" disabled={pending} aria-label={`Delete: ${short(r.text)}`}
                        onClick={async () => {
                          if (await confirm({ title: "Delete this Announcement?", description: `"${short(r.text)}" goes for good. To keep it for later, switch it off instead.`, confirmLabel: "Delete" })) run(kind.remove(r.id));
                        }}>Delete</Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      ) : <p className="text-sm">No Announcements yet.</p>}
      {dialog}
    </section>
  );
}

/** The form in the side panel: every field of an Announcement, a live preview, and the core's refusals in words. */
function AnnouncementForm({ row, kind }: { row?: AnnouncementRow; kind: AnnouncementsKind }) {
  const panel = useSlideOver();
  const router = useRouter();
  const zone = useZone();
  const uid = useId();
  const [text, setText] = useState(row?.text ?? "");
  const [href, setHref] = useState(row?.link?.href ?? "");
  const [label, setLabel] = useState(row?.link?.label ?? "");
  const [level, setLevel] = useState<AnnouncementLevel>(row?.level ?? "info");
  const [startsAt, setStartsAt] = useState(toLocalInput(row?.startsAt ?? null));
  const [endsAt, setEndsAt] = useState(toLocalInput(row?.endsAt ?? null));
  const [audience, setAudience] = useState<AnnouncementAudience>(row?.audience ?? "everyone");
  const [isPublic, setIsPublic] = useState(row?.public ?? false);
  const [dismissible, setDismissible] = useState(row?.dismissible ?? true);
  const [active, setActive] = useState(row?.active ?? true);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const left = ANNOUNCEMENT_TEXT_MAX - [...text].length;
  const hasLink = href.trim() !== "" || label.trim() !== "";

  const save = () => start(async () => {
    setError(null);
    // `active` is always sent, so an update says what it means and never leans on the stored value.
    const input = {
      text, link: hasLink ? { href: href.trim(), label } : null, level,
      ...(kind.installation ? { audience, public: audience === "everyone" && isPublic } : {}),
      startsAt: fromLocalInput(startsAt), endsAt: fromLocalInput(endsAt), dismissible, active,
    };
    const r: Result = await (row ? kind.update(row.id, input) : kind.create(input));
    if ("error" in r) { setError(r.error); return; }
    toast.success(r.message ?? "Saved.");
    router.refresh();
    panel.close();
  });

  return (
    <form className="px-4 pb-6 text-sm" onSubmit={(e) => { e.preventDefault(); save(); }}>
      <FieldGroup className="gap-4">
      <Field className="gap-1">
        <FieldLabel htmlFor={`${uid}-text`}>Words</FieldLabel>
        <Textarea id={`${uid}-text`} value={text} onChange={(e) => setText(e.target.value)} rows={3} autoFocus required aria-describedby={`${uid}-left`} />
        <p id={`${uid}-left`} className={left < 0 ? "text-xs text-destructive" : "text-xs text-muted-foreground"}>{left >= 0 ? `${left} characters left.` : `${-left} characters too many.`} Plain words, no markup.</p>
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field className="gap-1">
          <FieldLabel htmlFor={`${uid}-href`}>Link (optional)</FieldLabel>
          <Input id={`${uid}-href`} type="url" inputMode="url" value={href} onChange={(e) => setHref(e.target.value)} maxLength={ANNOUNCEMENT_URL_MAX} placeholder="https://" autoComplete="off" spellCheck={false} />
        </Field>
        <Field className="gap-1">
          <FieldLabel htmlFor={`${uid}-label`}>Words for the link</FieldLabel>
          <Input id={`${uid}-label`} value={label} onChange={(e) => setLabel(e.target.value)} maxLength={ANNOUNCEMENT_LABEL_MAX} required={hasLink} placeholder="Read more" autoComplete="off" />
        </Field>
      </div>
      <p className="-mt-2 text-xs text-muted-foreground">The link must start with https://. It is shown with these words and never opens by itself.</p>
      <Field className="gap-1">
        <FieldLabel htmlFor={`${uid}-level`}>Level</FieldLabel>
        <NativeSelect id={`${uid}-level`} value={level} onChange={(e) => setLevel(e.target.value as AnnouncementLevel)} className="w-full">
          <NativeSelectOption value="info">Info</NativeSelectOption>
          <NativeSelectOption value="warning">Warning (shown first)</NativeSelectOption>
        </NativeSelect>
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field className="gap-1">
          <FieldLabel htmlFor={`${uid}-start`}>Starts (optional)</FieldLabel>
          <Input id={`${uid}-start`} type="datetime-local" value={startsAt} onChange={(e) => setStartsAt(e.target.value)} />
        </Field>
        <Field className="gap-1">
          <FieldLabel htmlFor={`${uid}-end`}>Ends (optional)</FieldLabel>
          <Input id={`${uid}-end`} type="datetime-local" value={endsAt} onChange={(e) => setEndsAt(e.target.value)} />
        </Field>
      </div>
      <p className="-mt-2 text-xs text-muted-foreground">Times are in your browser&apos;s time zone ({zone}). Without a start it shows at once; without an end it stays until you switch it off.</p>
      {kind.installation && <Field className="gap-1">
        <FieldLabel htmlFor={`${uid}-audience`}>Shown to</FieldLabel>
        <NativeSelect id={`${uid}-audience`} value={audience} onChange={(e) => { setAudience(e.target.value as AnnouncementAudience); if (e.target.value !== "everyone") setIsPublic(false); }} className="w-full">
          <NativeSelectOption value="everyone">Everyone</NativeSelectOption>
          <NativeSelectOption value="demo">The demo only</NativeSelectOption>
        </NativeSelect>
      </Field>}
      <div className="space-y-2">
        {kind.installation && audience === "everyone" && (
          <label className="flex items-start gap-2 max-md:min-h-11 pointer-coarse:min-h-11"><Checkbox className="mt-0.5" checked={isPublic} onCheckedChange={(v) => setIsPublic(v === true)} /><span>Also show it on the sign-in page, to people who are not signed in</span></label>
        )}
        <label className="flex items-start gap-2 max-md:min-h-11 pointer-coarse:min-h-11"><Checkbox className="mt-0.5" checked={!dismissible} onCheckedChange={(v) => setDismissible(v !== true)} /><span>Cannot be dismissed (for a maintenance window that is running)</span></label>
        <label className="flex items-start gap-2 max-md:min-h-11 pointer-coarse:min-h-11"><Checkbox className="mt-0.5" checked={active} onCheckedChange={(v) => setActive(v === true)} /><span>Switched on</span></label>
      </div>
      <div className="space-y-1">
        <p className="font-medium" id={`${uid}-preview`}>Preview</p>
        <div role="group" aria-labelledby={`${uid}-preview`} className="flex items-start gap-2 rounded-[var(--radius-control)] border border-dashed border-border px-3 py-2 text-xs">
          <AnnouncementWords a={{ id: "preview", text: text.trim() || "Your words show here.", level, dismissible, ...(href.trim() && label.trim() ? { link: { href: href.trim(), label: label.trim() } } : {}) }} />
          <span className="shrink-0 text-muted-foreground">{dismissible ? "Can be dismissed" : "Stays: no dismiss button"}</span>
        </div>
      </div>
      {error && <p role="alert" className="text-destructive">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={pending || !text.trim()}>{row ? "Save" : "Add"}</Button>
        <Button type="button" variant="outline" onClick={() => panel.close()}>Cancel</Button>
      </div>
      </FieldGroup>
    </form>
  );
}
