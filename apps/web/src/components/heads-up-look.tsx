"use client";
// Look on a Heads-up (GLOSSARY: Heads-up, Route Tier): it opens Analyze, but a phone keeps the Metric's own page for a
// Heads-up about one Metric, as Analyze is Desktop-first. A phone is a narrow screen (docs/guides/phone-screens.md) or
// what the phone block counts as one, so a phone held sideways is not sent to the block's notice. Both addresses come
// from the core for the signed-in person; this only chooses between them.
import Link from "next/link";
import { useMedia } from "@/lib/use-media";
import { usePhoneMenu } from "./phone-menu";

/** The Look link: `phoneHref` where given is followed on a phone, else `href`. `full` makes it a whole page load. */
export function HeadsUpLook({ href, phoneHref, full = false, ...rest }: Omit<React.ComponentProps<"a">, "href"> & { href: string; phoneHref?: string; full?: boolean }) {
  const narrow = useMedia("(max-width: 639.98px)");
  const { active } = usePhoneMenu();
  const to = phoneHref && (narrow || active) ? phoneHref : href;
  return full ? <a href={to} {...rest} /> : <Link href={to} {...rest} />;
}
