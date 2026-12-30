"use client";
// "Where should it go?" before a Starter Kit's set-up (spec 0072; GLOSSARY: Pack, Workspace): a new Workspace with the
// kit's name, or this one. Nothing is made until the button is pressed. The new Workspace opens the same set-up there.
import { useState, useTransition, type ReactNode } from "react";
import type { KitWorkspaceOffer } from "@ziffr/core/kit-workspace";
import { LimitWay } from "@/components/limit-way";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { shown, unwrap } from "@/lib/action-error";
import { makeWorkspaceForKit } from "./actions";

/** The line under the new Workspace's name; null where there is no limit to name. */
const room = (more: number | null) => (more === null ? null : more === 0 ? "You can have no more Workspaces." : `You can have ${more} more ${more === 1 ? "Workspace" : "Workspaces"}.`);

/** The question, then the set-up (`children`). The answer stays while the set-up reads the page again. */
export function WhereTo({ workspaceId, offer, kit, here, children }: { workspaceId: string; offer: KitWorkspaceOffer | null; kit: string; here: string; children: ReactNode }) {
  const [asking, setAsking] = useState(offer !== null);
  const [choice, setChoice] = useState<"new" | "here">(offer?.more === 0 ? "here" : "new");
  const [name, setName] = useState(kit);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  if (!asking || !offer) return children;
  const none = offer.more === 0;
  // The answer names the Workspace it was given for.
  const answered = (id: string) => {
    const query = new URLSearchParams(window.location.search);
    query.set("where", id);
    return `?${query}`;
  };
  const go = () => {
    setError("");
    if (choice === "here") {
      window.history.replaceState(null, "", answered(workspaceId));
      setAsking(false);
      return;
    }
    start(async () => {
      try {
        const { id } = unwrap(await makeWorkspaceForKit(workspaceId, name));
        // A whole load: everything on the page belongs to the Workspace the person was in.
        window.location.assign(`${window.location.pathname}${answered(id)}`);
      } catch (e) {
        setError(shown(e));
      }
    });
  };
  const card = (on: boolean) => `rounded-lg border p-4 ${on ? "border-foreground" : ""}`;
  return (
    <form className="layout-reading space-y-4" onSubmit={(e) => { e.preventDefault(); go(); }}>
      <div>
        <h1 className="text-xl font-semibold">{kit}</h1>
        <p className="text-muted-foreground">Where should it go?</p>
      </div>
      <RadioGroup value={choice} onValueChange={(v) => setChoice(v as "new" | "here")} aria-label="Where should it go?" className="gap-3">
        <div className={card(choice === "new")}>
          <label className={`flex min-h-11 items-center gap-3 font-medium ${none ? "opacity-50" : "cursor-pointer"}`}>
            <RadioGroupItem value="new" disabled={none} />
            A new Workspace
          </label>
          {!none && choice === "new" && (
            <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} required aria-label="Name of the new Workspace" className="mt-2 min-h-11 text-base" />
          )}
          {room(offer.more) && <p className="mt-2 text-sm text-muted-foreground">{room(offer.more)}</p>}
          {offer.organisation && <p className="mt-2 break-words text-sm text-muted-foreground">It goes into the Organisation {offer.organisation}.</p>}
          {offer.help && <LimitWay help={offer.help} />}
        </div>
        <label className={`${card(choice === "here")} flex min-h-11 cursor-pointer items-center gap-3 font-medium`}>
          <RadioGroupItem value="here" />
          <span className="min-w-0 break-words">This Workspace · {here}</span>
        </label>
      </RadioGroup>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <Button type="submit" disabled={pending} className="min-h-11 w-full">
        {choice === "here" ? "Continue" : pending ? "Creating the Workspace" : "Create Workspace and continue"}
      </Button>
    </form>
  );
}
