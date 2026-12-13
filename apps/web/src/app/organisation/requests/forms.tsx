"use client";
// The Organisation Admin's request form and the withdraw button (GLOSSARY: Organisation Request; spec 0114). The core decides; this only asks.
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { shown, unwrap } from "@/lib/action-error";
import { fileAddRequest, withdrawRequest } from "./actions";

/** Asks for people to be added to one Workspace: addresses, the Workspace and a role. Nothing is added until its Owners say yes. */
export function AddPeopleForm({ workspaces }: { workspaces: { id: string; name: string }[] }) {
  const [pending, start] = useTransition();
  const [addresses, setAddresses] = useState("");
  const [workspace, setWorkspace] = useState(workspaces[0]?.id ?? "");
  const [role, setRole] = useState("member");
  return (
    <form className="flex flex-col gap-3" onSubmit={(e) => {
      e.preventDefault();
      start(async () => {
        try {
          const done = unwrap(await fileAddRequest(addresses, workspace, role));
          toast.success(done.state === "approved" ? "The invitations are on their way" : "Asked. The Workspace's Owners decide.");
          setAddresses("");
        } catch (err) {
          toast.error("That did not work", { description: shown(err) });
        }
      });
    }}>
      <div className="flex flex-col gap-1">
        <Label htmlFor="request-addresses">Email addresses</Label>
        <Textarea id="request-addresses" value={addresses} onChange={(e) => setAddresses(e.target.value)} rows={3} maxLength={5000} className="text-base md:text-sm" placeholder="anna@example.com, ben@example.com" />
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor="request-workspace">Workspace</Label>
        <NativeSelect id="request-workspace" value={workspace} onChange={(e) => setWorkspace(e.target.value)} className="w-full">
          {workspaces.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
        </NativeSelect>
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor="request-role">Role there</Label>
        <NativeSelect id="request-role" value={role} onChange={(e) => setRole(e.target.value)} className="w-full">
          <option value="guest">Guest</option>
          <option value="member">Member</option>
          <option value="admin">Admin</option>
        </NativeSelect>
      </div>
      <Button type="submit" className="h-11 w-full md:h-9 md:w-auto" disabled={pending || !addresses.trim() || !workspace}>Ask to add them</Button>
    </form>
  );
}

/** Takes a waiting request back. */
export function WithdrawButton({ id }: { id: number }) {
  const [pending, start] = useTransition();
  return (
    <Button type="button" variant="outline" className="h-11 w-full md:h-9 md:w-auto" disabled={pending} onClick={() => start(async () => {
      try {
        unwrap(await withdrawRequest(id));
        toast.success("Request withdrawn");
      } catch (err) {
        toast.error("That did not work", { description: shown(err) });
      }
    })}>Withdraw</Button>
  );
}
