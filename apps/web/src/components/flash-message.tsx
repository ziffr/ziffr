"use client";
// Shows the one-time message waiting after a redirect (lib/flash.ts), such as after deleting a Workspace. It stands after
// the Toaster in each shell, so the Toaster is listening when this speaks.
import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { toast } from "sonner";
import { FLASH_COOKIE, flashMessage } from "@/lib/flash";

/** Draws nothing; says the waiting message once and forgets it. */
export function FlashMessage() {
  const path = usePathname();
  useEffect(() => {
    const words = flashMessage(document.cookie);
    if (!words) return;
    document.cookie = `${FLASH_COOKIE}=; Max-Age=0; Path=/`;
    // Longer than usual: the page behind may still be moving on to the welcome.
    toast.success(words, { duration: 8000 });
  }, [path]);
  return null;
}
