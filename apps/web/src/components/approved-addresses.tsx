// The person's Approved Addresses for Deck Mails (GLOSSARY: Approved Address), on Connected assistants. There is no way to
// add one here: only the tick on the Send screen does.
import { listApprovedAddresses } from "@ziffr/core/deck-mails";
import { currentActor } from "@/lib/viewer";
import { RemoveAddressButton } from "@/components/deck-mail-buttons";

/** Shows nothing until an address is approved. */
export async function ApprovedAddresses() {
  const addresses = await listApprovedAddresses(await currentActor());
  if (!addresses.length) return null;
  return (
    <section id="deck-addresses" aria-label="Addresses a spoken yes is enough for" className="mt-8 max-w-3xl">
      <h2 className="mb-1 text-sm font-semibold">Addresses a spoken yes is enough for</h2>
      <p className="mb-2 text-xs text-muted-foreground">In this Workspace, an assistant may mail a deck to these after you say yes. You add one with the tick when you press Send.</p>
      <ul className="stock overflow-hidden rounded-[var(--radius-card)]">
        {addresses.map((a) => (
          <li key={a.id} className="flex items-center justify-between gap-3 border-b border-border px-4 py-2 last:border-0">
            <span className="min-w-0 break-all text-sm">{a.address}</span>
            <RemoveAddressButton id={a.id} address={a.address} />
          </li>
        ))}
      </ul>
    </section>
  );
}
