// Organisation Blocks kept from deleted accounts, on the Organisation's People page (GLOSSARY: Organisation Block; spec 0114).
import type { OrganisationDeletedBlock } from "@ziffr/core/organisation-people";
import { Card } from "@/components/ui/card";
import { UnblockButton } from "./buttons";

/** The entries the Admins see and can lift; nothing when there are none. */
export function DeletedBlocks({ blocks }: { blocks: OrganisationDeletedBlock[] }) {
  if (!blocks.length) return null;
  return (
    <section aria-labelledby="deleted-blocked" className="flex flex-col gap-2">
      <h2 id="deleted-blocked" className="text-base font-semibold">Blocked, account deleted</h2>
      <p className="text-sm text-muted-foreground">The block stays: it applies again if someone signs up with the same email address.</p>
      <ul className="flex flex-col gap-3">
        {blocks.map((b) => (
          <li key={b.personId}>
            <Card className="gap-2 p-4 text-sm">
              <p className="text-base font-medium break-words">{b.name}<span className="ml-2 text-xs font-medium text-destructive">Blocked</span></p>
              <p className="text-muted-foreground break-words">Account deleted. Blocked on {new Date(b.blockedAt).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })}.{b.note ? ` Reason: ${b.note}` : ""}</p>
              <UnblockButton personId={b.personId} name={b.name} />
            </Card>
          </li>
        ))}
      </ul>
    </section>
  );
}
