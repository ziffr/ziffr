"use client";
// The browser's backup for the phone block (spec 0055, #1915): a phone that asks for the desktop site looks like a
// computer to the server, so a narrow touch screen on a Desktop-first page is shown the same notice here. It uses the
// server's route table and notice, and never blocks the reverse (a computer is never given a notice).
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { PhoneNotice } from "@/components/phone-notice";
import { phoneByScreen, tierOfPath } from "@/lib/phone-block";

/** Covers a Desktop-first page with the notice on a narrow touch screen; nothing otherwise. Mounted only where the block is on and the server sent no notice. */
export function PhoneBlockGuard() {
  const path = usePathname();
  const [phone, setPhone] = useState(false);
  useEffect(() => {
    const coarse = window.matchMedia("(pointer: coarse)");
    const update = () => setPhone(phoneByScreen(window.innerWidth, coarse.matches));
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);
  if (!phone || tierOfPath(path) !== "desktop-first") return null;
  return (
    <div className="fixed inset-0 z-[100] overflow-y-auto bg-background p-4 pt-10">
      <PhoneNotice path={path} />
    </div>
  );
}
