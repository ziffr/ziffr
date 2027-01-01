// Keeps words about the trial off First Steps (GLOSSARY: First Steps), whose last screen says them once.
"use client";

import { usePathname } from "next/navigation";
import { FIRST_STEPS_PATH } from "@ziffr/core/first-steps-screens";

/** Draws its children on every page but First Steps. */
export function OutsideFirstSteps({ children }: { children: React.ReactNode }) {
  return usePathname() === FIRST_STEPS_PATH ? null : children;
}
