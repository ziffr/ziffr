"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { Share2 } from "lucide-react";
import { setGroupShare, setShare } from "@/app/canvas-actions";
import { accessWays, pendingShares } from "@/app/access-actions";
import { TakeOffHidden } from "@/components/take-off-hidden";
import { InviteAndShare, PendingRows } from "@/components/invite-and-share";
import { told } from "@/lib/action-toast";
import { useSlideOver } from "@/components/slide-over-host";
import { usePanel } from "@/lib/panel-param";
import { COULD_NOT_CHECK, removalSaid } from "@/components/share-sheet-words";
import { LeftOut, LeftOutNote, useDeckGaps } from "@/components/left-out";
import { Avatar } from "@/components/avatar";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Item, ItemActions, ItemContent, ItemMedia } from "@/components/ui/item";
import { NativeSelect } from "@/components/ui/native-select";
import { cn } from "@/lib/utils";
import type { AccessWay, PersonAccess } from "@ziffr/core/access-ways";
import type { PendingShare } from "@ziffr/core/invitation-shares";
import type { Group, Profile, Share } from "@ziffr/core/types";

/** GLOSSARY: Share, Slide-over. The Share button opens the share panel beside the page (`?panel=share` is its direct URL, and opening that link opens it).
 * The panel does one thing: who of the people already in the Workspace gets access to this thing, and what they may do with it
 * (an Owner or Admin can also invite someone new and share this with them in one step; inviting without a Share is on Members and Groups). `more` are related panels offered at the bottom ("Who can see this", "View links"):
 * they open on top of this one, which stays one step back. */
export function ShareSheet({ objectType, objectId, name, ownerId, people, shares, groups = [], reveals = {}, canInvite = false, primary, more = [], warning }: { objectType: "metric" | "dashboard" | "deck"; objectId: number; name: string; ownerId: string; people: Profile[]; shares: Share[]; groups?: Group[]; reveals?: Record<string, string[]>; /** May invite people (Owners and Admins, decided in the core): the panel offers to invite someone. Others are told whom to ask. */ canInvite?: boolean; /** Said above the list before anything is shared, such as what an open Total tells. */ warning?: string; /** The page's main button. */ primary?: boolean; /** Related panels offered at the bottom ("Who can see this", "View links"). */ more?: { label: string; icon: React.ReactNode; onClick: () => void }[] }) {
  const panel = useSlideOver();
  const [urlOpen, setUrlOpen] = usePanel("share");
  // Whether the host's panel is the one this button opened, so closing it can take `?panel=share` out of the address.
  const mine = useRef(false);
  const others = people.filter((p) => p.id !== ownerId && !p.contact);
  const n = others.filter((p) => shares.some((s) => s.object_type === objectType && s.object_id === objectId && s.user_id === p.id)).length + groups.filter((g) => shares.some((s) => s.object_type === objectType && s.object_id === objectId && s.group_id === g.id)).length;
  const show = () => {
    mine.current = true;
    setUrlOpen(true);
    panel.open({
      short: true,
      title: `Share \u201c${name}\u201d`,
      description: objectType === "dashboard"
        ? "Choose who sees this dashboard and what they may do. Everyone you share it with also sees the Metrics on it."
        : objectType === "deck"
          ? "Choose who sees this deck and what they may do. Everyone you share it with sees the Metrics its slides draw live, not the numbers they keep from a Snapshot."
          : "Choose who sees this Metric and what they may do. Only you can send it values unless you make someone its Submitter.",
      content: <ShareBody objectType={objectType} objectId={objectId} ownerId={ownerId} people={people} shares={shares} groups={groups} reveals={reveals} canInvite={canInvite} more={more} warning={warning} />,
    });
  };
  // A link with `?panel=share` opens the panel once the page is up.
  useEffect(() => { if (urlOpen && !mine.current) show(); }, [urlOpen]); // eslint-disable-line react-hooks/exhaustive-deps -- only when the address changes
  // The panel was closed (Escape, Close, another page): the address stops naming it. Only a change from open counts:
  // opened from a link, this runs once more before the host has the panel, and must not take the address away then.
  const wasOpen = useRef(panel.isOpen);
  useEffect(() => {
    if (wasOpen.current && !panel.isOpen && mine.current) { mine.current = false; setUrlOpen(false); }
    wasOpen.current = panel.isOpen;
  }, [panel.isOpen]); // eslint-disable-line react-hooks/exhaustive-deps -- only when it closes
  return (
    <Button type="button" onClick={show} variant={primary ? "default" : "outline"}>
      <Share2 aria-hidden /> Share{n ? <span className={cn("fig", primary ? "opacity-80" : "text-muted-foreground")}>{n}</span> : null}
    </Button>
  );
}

/** What each choice on the menu lets a person do, one plain line each, for the kind of thing shared (GLOSSARY: Viewer, Editor). */
const HINTS: Record<"metric" | "dashboard" | "deck", { viewer: string; editor: string }> = {
  metric: { viewer: "Can look at it, see its history and ask questions.", editor: "Can also change it and who submits it." },
  dashboard: { viewer: "Can look, see history and ask questions.", editor: "Can also arrange its widgets." },
  deck: { viewer: "Can present it.", editor: "Can also change its slides." },
};


/** One way of access in plain words, for the small text under a name (the same four ways as the user guide: owner, Submitter, a Share, a dashboard or deck). */
function wayWords(w: AccessWay): string {
  switch (w.kind) {
    case "owner": return "owns it";
    case "submitter": return w.standIn ? "stands in to submit it" : "submits it";
    case "direct": return "shared directly";
    case "item": return "through a Hierarchy";
    case "group": return w.everyone ? "through Everyone in the workspace" : `through Group ${w.name}`;
    case "on":
      if ("hidden" in w) return w.type === "deck" ? "in a deck you cannot see" : "on a dashboard you cannot see";
      return w.type === "deck" ? `in deck ${w.name}` : `on dashboard ${w.name}`;
  }
}
const LEVEL: Record<PersonAccess["level"], string> = { owner: "Owner", editor: "Editor", viewer: "Viewer", submitter: "Submitter" };

/** One row of "Who has access": a person, their level and every way it comes to them. Kept apart so a later "Invited, not joined yet" row can sit beside it. */
function AccessRow({ a, name, owner }: { a: PersonAccess; name: string; owner: boolean }) {
  return (
    <li className="text-sm">
      <span className="font-medium">{owner ? `${name} (owner)` : name}</span>
      <span className="text-muted-foreground"> · {LEVEL[a.level]}</span>
      <span className="block text-xs text-muted-foreground">{a.ways.map(wayWords).join(" · ")}</span>
    </li>
  );
}

/** The read-only list of "Who has access" (loading and empty states included). */
function AccessList({ access, failed, ownerId, nameOf }: { access: PersonAccess[] | null; failed: boolean; ownerId: string; nameOf: (id: string) => string }) {
  // A failed read says nothing about anyone: never "Nobody else yet" from an error.
  if (failed) return <p role="status" className="text-sm text-muted-foreground">{COULD_NOT_CHECK}</p>;
  if (access === null) return <p className="text-sm text-muted-foreground">Loading…</p>;
  if (access.length === 0) return <p className="text-sm text-muted-foreground">Nobody else yet.</p>;
  return <ul className="space-y-2">{access.map((a) => <AccessRow key={a.personId} a={a} name={nameOf(a.personId)} owner={a.personId === ownerId} />)}</ul>;
}

/** The share panel's content, in sections: who has access and from where, share with a person, share with a Group, good to know. Each change saves at once. */
function ShareBody({ objectType, objectId, ownerId, people, shares, groups, reveals, canInvite, more, warning }: { objectType: "metric" | "dashboard" | "deck"; objectId: number; ownerId: string; people: Profile[]; shares: Share[]; groups: Group[]; reveals: Record<string, string[]>; canInvite: boolean; more: { label: string; icon: React.ReactNode; onClick: () => void }[]; warning?: string }) {
  const [pending, start] = useTransition();
  // Contacts have no login: nothing is shared with them.
  const others = people.filter((p) => p.id !== ownerId && !p.contact);
  const initial = (id: string) => shares.find((s) => s.object_type === objectType && s.object_id === objectId && s.user_id === id)?.role ?? "";
  const [roles, setRoles] = useState<Record<string, string>>(() => Object.fromEntries(people.map((p) => [p.id, initial(p.id)])));
  const roleOf = (id: string) => roles[id] ?? "";
  const [groupRoles, setGroupRoles] = useState<Record<number, string>>(() => Object.fromEntries(groups.map((g) => [g.id, shares.find((s) => s.object_type === objectType && s.object_id === objectId && s.group_id === g.id)?.role ?? ""])));
  // Said beside each name before anything is shared (spec 0061).
  const gaps = useDeckGaps(objectType === "deck" ? objectId : null);
  // Who has access and from where: asked of the core when the panel opens and after each change; it names only what this person may know.
  const [access, setAccess] = useState<PersonAccess[] | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const [find, setFind] = useState("");
  const [checkFailed, setCheckFailed] = useState(false);
  const [waiting, setWaiting] = useState<PendingShare[]>([]);
  // Shares waiting for an invitation to be accepted: only for a person who may share this; a failed read shows none rather than a wrong list.
  const loadWaiting = () => pendingShares(objectType, objectId).then((r) => setWaiting(r as PendingShare[])).catch(() => setWaiting([]));
  const load = () => { loadWaiting(); return accessWays(objectType, objectId).then((a) => { setAccess(a as PersonAccess[]); setCheckFailed(false); }).catch(() => setCheckFailed(true)); };
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps -- once, when opened
  const nameOf = (id: string) => people.find((p) => p.id === id)?.name ?? "Someone";
  const hint = HINTS[objectType];
  const hintFor = (role: string) => (role === "viewer" ? hint.viewer : role === "editor" ? hint.editor : "Does not see it through a Share.");
  /** After a Share is taken away: says what is left for that person, from the core, so the owner is not told they lost it when they did not. */
  const afterChange = async (id: string, name: string, removed: boolean) => {
    const a = (await accessWays(objectType, objectId).catch(() => null)) as PersonAccess[] | null;
    setCheckFailed(!a);
    if (a) setAccess(a);
    setSaid(removed ? removalSaid(name, id, a, wayWords) : null);
  };
  const shown = find.trim() ? others.filter((p) => p.name.toLowerCase().includes(find.trim().toLowerCase())) : others;
  const select = (label: string, value: string, onChange: (v: string) => void) => (
    <NativeSelect aria-label={label} disabled={pending} value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">No access</option>
      <option value="viewer">Viewer</option>
      <option value="editor">Editor</option>
    </NativeSelect>
  );
  return (
    <div className="flex min-h-full flex-col gap-5">
        {warning && <Alert role="note">{warning}</Alert>}
        <LeftOutNote gaps={gaps} />
        {said && <Alert role="status">{said}</Alert>}
        <section aria-labelledby="share-who" className="space-y-2">
          <h3 id="share-who" className="text-sm font-semibold">Who has access</h3>
          <p className="text-xs text-muted-foreground">Everyone who sees this, and where their access comes from. A person can have it in several ways.</p>
          <AccessList access={access} failed={checkFailed} ownerId={ownerId} nameOf={nameOf} />
          <PendingRows rows={waiting} objectType={objectType} onDone={load} />
          {objectType === "metric" && <TakeOffHidden metricId={objectId} refreshKey={access} onDone={load} />}
        </section>
        <section aria-labelledby="share-person" className="space-y-2">
          <h3 id="share-person" className="text-sm font-semibold">Share with a person</h3>
          <p className="text-xs text-muted-foreground">{canInvite ? "People already in this workspace. To add someone new, use Invite and share below, or go to " : "Only people already in this workspace. To add someone new, go to "}<Link href="/team" className="inline-flex min-h-11 items-center underline underline-offset-2">Members and Groups</Link>{canInvite ? "." : " (ask an Owner or Admin: only they can add people)."}</p>
          <dl className="space-y-0.5 text-xs text-muted-foreground">
            <div><dt className="inline font-medium text-foreground">No access: </dt><dd className="inline">no Share to this person.</dd></div>
            <div><dt className="inline font-medium text-foreground">Viewer: </dt><dd className="inline">{hint.viewer}</dd></div>
            <div><dt className="inline font-medium text-foreground">Editor: </dt><dd className="inline">{hint.editor}</dd></div>
          </dl>
          {others.length > 6 && <Input type="search" aria-label="Find a person" placeholder="Find a person" value={find} onChange={(e) => setFind(e.target.value)} />}
          {others.length === 0 && <p className="text-sm text-muted-foreground">Nobody else is in this workspace yet.</p>}
          <ul className="space-y-2">
            {shown.map((p) => (
              <Item key={p.id} render={<li />} size="xs" className="flex-nowrap gap-3 p-0 text-sm">
                <ItemMedia><Avatar p={p} /></ItemMedia>
                <ItemContent className="min-w-0"><span>{p.name}<span className="block text-xs text-muted-foreground">{hintFor(roleOf(p.id))}</span><Reveals names={reveals[p.id]} /><LeftOut gaps={gaps?.who[p.id]} /></span></ItemContent>
                <ItemActions>
                  {select(`Access for ${p.name}`, roleOf(p.id), (v) => {
                    setRoles((r) => ({ ...r, [p.id]: v }));
                    start(async () => { const r = await setShare(objectType, objectId, p.id, (v || null) as never); if (!told(r, "Not shared")) await afterChange(p.id, p.name, !v); });
                  })}
                </ItemActions>
              </Item>
            ))}
          </ul>
          {canInvite && <InviteAndShare objectType={objectType} objectId={objectId} hints={hint} onDone={load} />}
        </section>
        {groups.length > 0 && (
          <section aria-labelledby="share-group" className="space-y-2">
            <h3 id="share-group" className="text-sm font-semibold">Share with a Group</h3>
            <p className="text-xs text-muted-foreground">Everyone in the workspace is every Member, now and later. Guests are not in it.</p>
            <ul className="space-y-2">
              {groups.map((g) => (
                <Item key={g.id} render={<li />} size="xs" className="flex-nowrap gap-3 p-0 text-sm">
                  <ItemMedia><span aria-hidden className="flex size-8 items-center justify-center rounded-full border border-border text-sm font-semibold">{g.name[0]}</span></ItemMedia>
                  <ItemContent className="min-w-0"><span>{g.name}<span className="block text-xs text-muted-foreground">{g.members.map((id) => people.find((p) => p.id === id)?.name.split(" ")[0]).filter(Boolean).join(", ")}</span><Reveals names={reveals[`g${g.id}`]} /><LeftOut gaps={gaps?.who[`g${g.id}`]} /></span></ItemContent>
                  <ItemActions>
                    {select(`Access for ${g.name}`, groupRoles[g.id] ?? "", (v) => {
                      setGroupRoles((r) => ({ ...r, [g.id]: v }));
                      start(async () => { const r = await setGroupShare(objectType, objectId, g.id, (v || null) as never); if (!told(r, "Not shared")) { await afterChange(`g${g.id}`, g.name, false); setSaid(!v ? `${g.name} no longer has a Share. People in it who have another way keep seeing this: see Who has access.` : null); } });
                    })}
                  </ItemActions>
                </Item>
              ))}
            </ul>
          </section>
        )}
        <section aria-labelledby="share-know" className="space-y-1">
          <h3 id="share-know" className="text-sm font-semibold">Good to know</h3>
          <ul className="list-disc space-y-1 pl-4 text-xs text-muted-foreground">
            <li>Being a Member gives no {objectType === "metric" ? "Metric" : objectType} by itself.</li>
            <li>Removing a Share leaves the other ways.</li>
            <li>{objectType === "metric" ? "A single Metric has no View Link. To show it to someone without an account, put it on a dashboard and make a View Link." : "To show it to someone without an account, make a View Link."}</li>
          </ul>
        </section>
      {more.length > 0 && (
        <div className="-mx-4 -mb-4 mt-auto flex flex-wrap gap-2 border-t bg-muted/50 p-3">
          {more.map((m) => (
            <Button key={m.label} type="button" variant="ghost" size="sm" onClick={m.onClick}>{m.icon} {m.label}</Button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Says what a share shows that was not shared on its own (GLOSSARY: Share). */
function Reveals({ names }: { names?: string[] }) {
  if (!names?.length) return null;
  return <span className="block text-xs text-[var(--ring)]">They will also see {names.length > 3 ? `${names.slice(0, 3).join(", ")} and ${names.length - 3} more` : names.join(", ")}</span>;
}
