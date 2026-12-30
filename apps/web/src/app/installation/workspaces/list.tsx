"use client";
// The Workspaces as a table (spec 0066 and 0084 ticket B6; GLOSSARY: Workspace, Trial Workspace, Workspace Limit, Role): one
// row per Workspace with its Owners, kind, trial, people by Role, limit and dates, and a menu to its own page where it can
// be changed. It holds only what the page shows; the core decides.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { MoreHorizontalIcon } from "lucide-react";
import type { InstallationWorkspace } from "@ziffr/core/installation-workspaces";
import { RelativeTime } from "@/components/relative-time";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { RoleCounts } from "../panel-list";
import { limitWords } from "../limit-words";
import { KindBadges, TrialWords } from "./words";

/** The table, by name. */
export function WorkspaceList({ workspaces, pinned }: { workspaces: InstallationWorkspace[]; pinned: boolean }) {
  return (
    <Table aria-label="Workspaces" className="text-sm">
      <TableHeader>
        <TableRow>
          <TableHead>Name</TableHead><TableHead>Owners</TableHead><TableHead>Kind</TableHead><TableHead>Trial</TableHead><TableHead>People by Role</TableHead>
          <TableHead>Limit</TableHead><TableHead>Made</TableHead><TableHead>Last used</TableHead><TableHead className="w-10"><span className="sr-only">Actions</span></TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>{workspaces.map((w) => <WorkspaceRow key={w.workspaceId} workspace={w} pinned={pinned} />)}</TableBody>
    </Table>
  );
}

/** One Workspace: a row, and the menu at its end. */
function WorkspaceRow({ workspace: w, pinned }: { workspace: InstallationWorkspace; pinned: boolean }) {
  const router = useRouter();
  const href = `/installation/workspaces/${w.workspaceId}`;
  const owners = w.owners.map((o) => o.name).join(", ");
  return (
    <TableRow>
      <TableCell className="max-w-48 truncate font-medium">
        <Link href={href} className="underline-offset-2 hover:underline">{w.name}</Link>
        {w.organisation && <span className="block truncate text-xs font-normal text-muted-foreground" title={w.organisation.name}>{w.organisation.name}</span>}
      </TableCell>
      <TableCell className="max-w-48 truncate text-muted-foreground" title={owners}>{owners || "No Owner"}</TableCell>
      <TableCell className="space-x-1 whitespace-nowrap"><KindBadges workspace={w} /></TableCell>
      <TableCell className="whitespace-nowrap"><TrialWords workspace={w} /></TableCell>
      <TableCell><RoleCounts roles={w.roles} /></TableCell>
      <TableCell className="whitespace-nowrap">{limitWords(w)}{w.overSince && <> (over)</>}</TableCell>
      <TableCell className="whitespace-nowrap"><RelativeTime at={w.createdAt} /></TableCell>
      <TableCell className="whitespace-nowrap">{w.lastUsedAt ? <RelativeTime at={w.lastUsedAt} /> : "Never"}</TableCell>
      <TableCell>
        <DropdownMenu>
          <DropdownMenuTrigger aria-label={`Actions for ${w.name}`} className="flex size-8 items-center justify-center rounded-[var(--radius-control)] hover:bg-muted max-md:size-11">
            <MoreHorizontalIcon className="size-4" aria-hidden />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-52">
            <DropdownMenuItem onClick={() => router.push(href)}>Open</DropdownMenuItem>
            {!pinned && <DropdownMenuItem onClick={() => router.push(`${href}#actions`)}>Change limit</DropdownMenuItem>}
            {w.extendable && <DropdownMenuItem onClick={() => router.push(`${href}#actions`)}>Give more days</DropdownMenuItem>}
          </DropdownMenuContent>
        </DropdownMenu>
      </TableCell>
    </TableRow>
  );
}
