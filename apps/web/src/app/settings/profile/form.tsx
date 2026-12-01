"use client";
// Your name and colour, your email and signing out (spec 0006, ticket #94). The core checks the name and colour again.
import { shown, unwrap } from "@/lib/action-error";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Check, LogOut } from "lucide-react";
import { SettingsSection } from "@/components/page-templates";
import { Button, buttonVariants } from "@/components/ui/button";
import { Field, FieldDescription, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { updateMyProfile } from "@/app/settings-actions";
import { signOut } from "@/app/auth-actions";
import { cn } from "@/lib/utils";

/** The form for your own profile; in the demo it only shows. */
export function ProfileForm({ name, color, colors, email, demo }: { name: string; color: string; colors: string[]; email: string | null; demo: boolean }) {
  const [pending, start] = useTransition();
  const [n, setN] = useState(name);
  const [c, setC] = useState(color);
  const changed = n.trim() !== name || c !== color;
  const save = () => start(async () => {
    try { unwrap(await updateMyProfile({ name: n, color: c })); toast.success("Saved"); } catch (err) { toast.error("Not saved", { description: shown(err) }); }
  });
  return (
    <>
      <form onSubmit={(e) => { e.preventDefault(); save(); }}>
        <SettingsSection title="Name and colour" footer={demo ? (
          <p className="text-sm text-muted-foreground">The demo&apos;s people keep their names and colours.</p>
        ) : (
          <Button type="submit" disabled={pending || !changed || !n.trim()}>Save</Button>
        )}>
          <Field>
            <FieldLabel htmlFor="profile-name">Name</FieldLabel>
            <Input id="profile-name" value={n} onChange={(e) => setN(e.target.value)} maxLength={80} disabled={demo || pending} autoComplete="name" />
          </Field>
          <FieldSet className="gap-1">
            <FieldLegend variant="label">Colour</FieldLegend>
            <FieldDescription>Shown with your initial where people are picked, such as in share dialogs.</FieldDescription>
            <div className="mt-1 flex flex-wrap gap-2" role="radiogroup" aria-label="Colour">
              {colors.map((k) => (
                <button
                  key={k}
                  type="button"
                  role="radio"
                  aria-checked={c === k}
                  aria-label={`Colour ${k}`}
                  disabled={demo || pending}
                  onClick={() => setC(k)}
                  className={cn("flex size-11 items-center justify-center rounded-full text-sm font-medium text-white ring-offset-2 ring-offset-card focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-70", c === k && "ring-2 ring-foreground")}
                  style={{ background: k }}
                >
                  {c === k ? <Check aria-hidden className="size-4" /> : (n.trim()[0] ?? "?")}
                </button>
              ))}
            </div>
          </FieldSet>
        </SettingsSection>
      </form>

      <SettingsSection title="Email" description={demo ? "A made-up address: the demo sends no email." : "The address you signed in with. It cannot be changed here."}>
        {email ? <p className="text-sm [overflow-wrap:anywhere]">{email}</p> : <p className="text-sm text-muted-foreground">No proven address: you signed in a way that does not prove one.</p>}
      </SettingsSection>

      <SettingsSection title={demo ? "Leave the demo" : "Sign out"}>
        <div>
          {demo ? (
            <a href="/demo/leave" className={buttonVariants({ variant: "outline" })}><LogOut aria-hidden /> Leave the demo</a>
          ) : (
            <Button type="button" variant="outline" disabled={pending} onClick={() => start(() => signOut())}><LogOut aria-hidden /> Sign out</Button>
          )}
        </div>
      </SettingsSection>
    </>
  );
}
