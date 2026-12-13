"use client";
// GLOSSARY: Invitation, Share, Member, Guest, Viewer, Editor. The Share panel's "Invite and share": someone who is not in the Workspace yet is invited (as a Member or
// a Guest) and given access to THIS thing in one step; the Share takes effect when they accept. Settings, Members and Groups invites without a Share.
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { inviteAndShare, withdrawPendingShare } from "@/app/team-actions";
import { shown, unwrap } from "@/lib/action-error";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Item, ItemActions, ItemContent } from "@/components/ui/item";
import { WORKSPACE_ROLE_WORDS } from "@ziffr/core/role-words";
import type { PendingShare } from "@ziffr/core/invitation-shares";

type Kind = "metric" | "dashboard" | "deck";

/** The one-step invite: address, the person's place in the Workspace, and the access level for this thing. A Guest is only ever given a view. */
export function InviteAndShare({ objectType, objectId, hints, onDone }: { objectType: Kind; objectId: number; hints: { viewer: string; editor: string }; onDone: () => void }) {
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<"member" | "guest">("member");
  const [access, setAccess] = useState<"viewer" | "editor">("viewer");
  const [link, setLink] = useState<{ url: string; emailed: boolean } | null>(null);
  const [pending, start] = useTransition();
  const level = role === "guest" ? "viewer" : access;
  return (
    <form
      aria-label="Invite and share"
      className="space-y-2 rounded-md border border-border p-3"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          try {
            const made = unwrap(await inviteAndShare({ email, role, type: objectType, id: objectId, access: level }));
            setLink({ url: made.link, emailed: made.emailed });
            toast.success(made.emailed ? `Invited ${email}` : "Invitation made: copy the link and send it yourself");
            setEmail("");
            onDone();
          } catch (err) { toast.error("Not done", { description: shown(err) }); }
        });
      }}
    >
      <h4 className="text-sm font-medium">Invite someone new and share this</h4>
      <label className="block text-xs text-muted-foreground">Email address<Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@company.com" className="mt-1" /></label>
      <label className="block text-xs text-muted-foreground">Their place in the workspace
        <NativeSelect value={role} onChange={(e) => setRole(e.target.value as "member" | "guest")} className="mt-1 w-full">
          <option value="member">{WORKSPACE_ROLE_WORDS.member.label}</option>
          <option value="guest">{WORKSPACE_ROLE_WORDS.guest.label}</option>
        </NativeSelect>
        <span className="mt-1 block">{WORKSPACE_ROLE_WORDS[role].line}</span>
      </label>
      <label className="block text-xs text-muted-foreground">What they may do with this
        <NativeSelect value={level} disabled={role === "guest"} onChange={(e) => setAccess(e.target.value as "viewer" | "editor")} className="mt-1 w-full">
          <option value="viewer">Viewer</option>
          {role === "member" && <option value="editor">Editor</option>}
        </NativeSelect>
        <span className="mt-1 block">{level === "editor" ? hints.editor : hints.viewer}{role === "guest" ? " A Guest can only look." : ""}</span>
      </label>
      <p className="text-xs text-muted-foreground">They see this only once they accept the invitation.</p>
      <Button type="submit" variant="outline" disabled={pending}>Invite and share</Button>
      {link && <p className="text-xs">{link.emailed ? "Emailed. You can also send this link yourself:" : "Not emailed. Send this link yourself:"} <Input readOnly value={link.url} onFocus={(e) => e.target.select()} aria-label="Invitation link" className="mt-1 w-full font-mono" /></p>}
    </form>
  );
}

/** The rows of "Invited, not joined yet": who was invited, as what, and what they will see once they accept, each with a way to take the Share back. */
export function PendingRows({ rows, objectType, onDone }: { rows: PendingShare[]; objectType: Kind; onDone: () => void }) {
  const [pending, start] = useTransition();
  if (!rows.length) return null;
  const thing = objectType === "dashboard" ? "this dashboard" : objectType === "deck" ? "this deck" : "this Metric";
  return (
    <div className="space-y-1">
      <h4 className="text-sm font-medium">Invited, not joined yet</h4>
      <ul className="space-y-2">
        {rows.map((r) => (
          <Item key={r.id} render={<li />} size="xs" className="flex-nowrap gap-3 p-0 text-sm">
            <ItemContent className="min-w-0">
              <span className="break-words font-medium">{r.email}</span>
              <span className="block text-xs text-muted-foreground">Will see {thing} as {r.role === "editor" ? "Editor" : "Viewer"} once they accept, invited as a {r.invitedAs === "guest" ? "Guest" : "Member"}.</span>
            </ItemContent>
            <ItemActions>
              <Button type="button" variant="ghost" size="sm" disabled={pending} aria-label={`Take back the share for ${r.email}`}
                onClick={() => start(async () => { try { unwrap(await withdrawPendingShare(r.id)); toast.success("Share taken back: the invitation stays"); onDone(); } catch (err) { toast.error("Not done", { description: shown(err) }); } })}>
                Take back
              </Button>
            </ItemActions>
          </Item>
        ))}
      </ul>
    </div>
  );
}
