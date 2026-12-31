"use client";
// A team template's own menu in the Pool and a dashboard's Add widget panel: everyone sees its versions (in the side panel, spec 0050); only its creator renames or deletes it.
import { useTransition, useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { told } from "@/lib/action-toast";
import { GitBranch, MoreHorizontal, PencilLine, Trash2 } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useSlideOver } from "./slide-over-host";
import { VersionsPanel } from "./versions-panel";
import { deleteTemplate, renameTemplate } from "@/app/template-actions";
import type { Profile, TeamTemplate } from "@ziffr/core/types";
import { useConfirm } from "./confirm-dialog";
import { cn } from "@/lib/utils";

/** A team template's name and what it is for, in the side panel. */
function RenameForm({ t, onDone }: { t: TeamTemplate; onDone: () => void }) {
  const [name, setName] = useState(t.name);
  const [description, setDescription] = useState(t.description);
  const [pending, start] = useTransition();
  const id = useId();
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => { if (told(await renameTemplate(t.id, name, description), "Not renamed")) return; onDone(); });
      }}
    >
      <Field className="gap-1">
        <FieldLabel htmlFor={`${id}-name`}>Template name</FieldLabel>
        <Input id={`${id}-name`} value={name} onChange={(e) => setName(e.target.value)} autoFocus />
      </Field>
      <Field className="gap-1">
        <FieldLabel htmlFor={`${id}-for`}>What it is for</FieldLabel>
        <Input id={`${id}-for`} value={description} onChange={(e) => setDescription(e.target.value)} />
      </Field>
      <Button type="submit" className="w-full" disabled={pending || !name.trim()}>Save</Button>
    </form>
  );
}

/** The ⋯ menu of one team template. In a row of the Pool it shows when pointed at; `shown` keeps it there. */
export function TemplateMenu({ t, mine, people, shown = false, onDeleted }: { t: TeamTemplate; mine: boolean; people: Profile[]; shown?: boolean; onDeleted?: () => void }) {
  const panel = useSlideOver();
  const [, start] = useTransition();
  const router = useRouter();
  const { confirm, dialog } = useConfirm();
  return (
    <>
      {dialog}
      <DropdownMenu>
        <DropdownMenuTrigger aria-label={`More for ${t.name}`} className={cn("flex size-7 shrink-0 items-center justify-center rounded-[var(--radius-control)] text-muted-foreground hover:bg-muted", shown ? "max-lg:size-11" : "opacity-0 group-hover/item:opacity-100 focus-visible:opacity-100 data-[popup-open]:opacity-100")}>
          <MoreHorizontal className="size-4" />
        </DropdownMenuTrigger>
        <DropdownMenuContent className="w-48">
          {mine && (
            <DropdownMenuItem
              onClick={() => setTimeout(() => panel.open({ title: "Rename template", short: true, content: <RenameForm t={t} onDone={panel.back} /> }), 0)}
            >
              <PencilLine /> Rename…
            </DropdownMenuItem>
          )}
          <DropdownMenuItem onClick={() => setTimeout(() => panel.open({ title: `Versions of ${t.name}`, content: <VersionsPanel type="template" id={t.id} people={people} onRestored={() => router.refresh()} hideTitle /> }), 0)}><GitBranch /> Versions…</DropdownMenuItem>
          {mine && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                className="text-destructive"
                onClick={async () => {
                  if (!(await confirm({ title: `Delete the template “${t.name}”?`, description: "Widgets made from it stay as they are. Nobody can start a new widget from it.", confirmLabel: "Delete template" }))) return;
                  start(async () => { if (told(await deleteTemplate(t.id), "Not deleted")) return; onDeleted?.(); toast.success("Template deleted"); });
                }}
              >
                <Trash2 /> Delete
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  );
}
