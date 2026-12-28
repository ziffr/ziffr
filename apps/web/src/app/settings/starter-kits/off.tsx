// What a screen says while the connection to the Marketplace is off (spec 0070; GLOSSARY: Marketplace, Starter Kit):
// never "check back later". Only whether the viewer is an Installation Admin comes to it, to offer them the way there.
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { panelPath } from "@/lib/panel-routes";

/** The off block, with the way to the setting for Installation Admins. */
export function MarketplaceOff({ admin }: { admin: boolean }) {
  return (
    <div role="status" className="stock flex flex-col items-center gap-3 rounded-[var(--radius-card)] px-4 py-10 text-center">
      <p className="max-w-[46ch] text-sm"><strong className="block text-base font-medium">The Marketplace connection is off on this Ziffr.</strong> You can add a Starter Kit from a file.</p>
      {admin
        ? <Link href={panelPath("feature-access", "marketplace")} className={buttonVariants({ variant: "outline", className: "h-11 w-full sm:h-9 sm:w-auto" })}>Marketplace settings</Link>
        : <p className="text-sm text-muted-foreground">Whoever runs this Ziffr can turn it on.</p>}
    </div>
  );
}
