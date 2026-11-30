"use client";
// Whether the slide editor can show on this Installation (GLOSSARY: Deck; spec 0069): without its license key an
// https:// address shows a notice in its place, so nothing offers a new deck that would end there.
import { useEffect, useState } from "react";
import { useSlideLicense } from "./slide-license";
import { needsLicenseKey } from "./slide-license-rules";

/** True where a new drawn deck can be shown, false where it would end on the license notice, null while unknown. */
export function useSlideEditorShows(wanted = true): boolean | null {
  const license = useSlideLicense(wanted);
  // The address is only known in the browser, so the first render says nothing.
  const [needed, setNeeded] = useState<boolean | null>(null);
  useEffect(() => setNeeded(needsLicenseKey(window.location, process.env.NODE_ENV === "production")), []);
  if (needed === null) return null;
  if (!needed) return true;
  return license ? !!license.key : null;
}
