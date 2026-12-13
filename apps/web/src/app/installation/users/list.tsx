"use client";
// The Users as a table (spec 0066 and 0084 ticket B6; GLOSSARY: User, Blocked User, Installation Admin, Role): one row per
// User with how they stand, their Workspaces by Role and their dates, and a menu of what may be done. Opening a row shows the
// person's own page. It holds only what the page shows; the core decides.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { MoreHorizontalIcon } from "lucide-react";
import type { InstallationUser } from "@ziffr/core/installation-users";
import { RelativeTime } from "@/components/relative-time";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PanelBadge, RoleCounts, USER_STATUS } from "../panel-list";
import { deleteAccountReason } from "./delete-account-reason";
import { useUserActions } from "./user-actions";

/** The table, newest sign-up first. */
export function UserList({ users }: { users: InstallationUser[] }) {
  return (
    <Table aria-label="Users" className="text-sm">
      <TableHeader>
        <TableRow>
          <TableHead>Name</TableHead><TableHead>Email</TableHead><TableHead>Status</TableHead><TableHead>Workspaces by Role</TableHead>
          <TableHead>Last sign-in</TableHead><TableHead>Signed up</TableHead><TableHead className="w-10"><span className="sr-only">Actions</span></TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>{users.map((u) => <UserRow key={u.userId} user={u} />)}</TableBody>
    </Table>
  );
}

/** One User: a row, and the menu at its end. */
function UserRow({ user: u }: { user: InstallationUser }) {
  const a = useUserActions(u);
  const router = useRouter();
  const href = `/installation/users/${u.userId}`;
  return (
    <TableRow>
      <TableCell className="max-w-48 truncate font-medium">
        <Link href={href} className="underline-offset-2 hover:underline">{u.name || "No name yet"}</Link>{u.you && <span className="font-normal text-muted-foreground"> (you)</span>}
      </TableCell>
      <TableCell className="max-w-56 truncate text-muted-foreground" title={u.email ?? undefined}>{u.email ?? "No email address"}</TableCell>
      <TableCell className="space-x-1 whitespace-nowrap">
        <PanelBadge tone={USER_STATUS[u.status].tone}>{USER_STATUS[u.status].label}</PanelBadge>
        {u.installationAdmin && <PanelBadge>Installation Admin</PanelBadge>}
      </TableCell>
      <TableCell><RoleCounts roles={u.roles} /></TableCell>
      <TableCell className="whitespace-nowrap">{u.lastSignInAt ? <RelativeTime at={u.lastSignInAt} /> : "Never"}</TableCell>
      <TableCell className="whitespace-nowrap">{u.signedUpAt ? <RelativeTime at={u.signedUpAt} /> : "Unknown"}</TableCell>
      <TableCell>
        {a.dialog}
        <DropdownMenu>
          <DropdownMenuTrigger aria-label={`Actions for ${a.who}`} disabled={a.pending} className="flex size-8 items-center justify-center rounded-[var(--radius-control)] hover:bg-muted max-md:size-11">
            <MoreHorizontalIcon className="size-4" aria-hidden />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-72">
            <DropdownMenuItem onClick={() => router.push(href)}>Open</DropdownMenuItem>
            <DropdownMenuItem onClick={a.signOut}>Sign out everywhere</DropdownMenuItem>
            {u.status === "blocked" ? <DropdownMenuItem onClick={a.unblock}>Unblock</DropdownMenuItem> : a.mayBlock && (<><DropdownMenuSeparator /><DropdownMenuItem variant="destructive" onClick={a.block}>Block</DropdownMenuItem></>)}
            {a.mayBlock && u.email && (() => {
              const reason = deleteAccountReason(u.roles);
              return (<>
                <DropdownMenuItem variant="destructive" disabled={!!reason} onClick={() => router.push(`${href}#delete-account`)}>Delete account</DropdownMenuItem>
                <DropdownMenuItem variant="destructive" onClick={() => router.push(`${href}/delete`)}>Delete account and its Workspaces</DropdownMenuItem>
                {reason && <p className="px-2 pb-1.5 text-xs text-muted-foreground">{reason}</p>}
              </>);
            })()}
          </DropdownMenuContent>
        </DropdownMenu>
      </TableCell>
    </TableRow>
  );
}
