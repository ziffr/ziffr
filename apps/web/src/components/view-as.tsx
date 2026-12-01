"use client";
import { useId, useTransition } from "react";
import { setViewer } from "@/app/actions";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import type { Profile } from "@ziffr/core/types";

// The Workspace Role, not the job title (GLOSSARY: Role): a visitor sees what an Owner, Admin, Member and Guest each get.
const ROLE_NAMES: Record<string, string> = { owner: "Owner", admin: "Admin", member: "Member", guest: "Guest" };

export function ViewAs({ profiles, current, roles }: { profiles: Profile[]; current: string; roles: Record<string, string> }) {
  const [pending, start] = useTransition();
  const id = useId();
  return (
    <span className="flex items-center gap-2 text-sm max-md:text-xs">
      <Label htmlFor={id} className="font-normal text-muted-foreground max-md:text-xs max-[359px]:sr-only">Viewing as</Label>
      <NativeSelect id={id} value={current} disabled={pending} onChange={(e) => start(() => setViewer(e.target.value))} className="font-medium">
        {profiles.map((p) => (
          <NativeSelectOption key={p.id} value={p.id}>
            {p.name.split(" ")[0]}, {roles[p.id] ? ROLE_NAMES[roles[p.id]] ?? roles[p.id] : p.role.toLowerCase()}
          </NativeSelectOption>
        ))}
      </NativeSelect>
    </span>
  );
}
