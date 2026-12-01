"use server";
// Setting up from a Pack (spec 0030, ticket 277; GLOSSARY: Pack): thin calls into the core, which checks who may
// (Owners and Admins), that the install is of this Workspace, and everything asked for before making anything.
import { revalidatePath } from "next/cache";
import { currentActor } from "@/lib/viewer";
import { attempt } from "@/lib/action-result";
import { packSetupOptions, setUpStep, type PackSetupInput, type SetupRun } from "@ziffr/core/pack-setup";
import { planPackSetup } from "@ziffr/core/pack-setup-plan";
import { packLineStart } from "@ziffr/core/pack-setup-adding";
import { pickPackMetrics } from "@ziffr/core/pack-pick";
import { fillSetUpNumbers } from "@ziffr/core/practice-fill";

/** What setting up from an installed Pack offers. */
export async function packSetup(installId: number) {
  return attempt(async () => packSetupOptions(await currentActor(), Number(installId)));
}

/** What adding a line to what was set up from an installed Pack starts with. */
export async function lineStart(installId: number, repeat: string) {
  return attempt(async () => packLineStart(await currentActor(), Number(installId), String(repeat)));
}

/** What setting up what the person has picked so far would do; nothing is written. */
export async function planSetUp(installId: number, input: PackSetupInput) {
  return attempt(async () => planPackSetup(await currentActor(), Number(installId), input));
}

/** Takes one step of setting up what the person picked from an installed Pack: the first without `run`, each further
 * one with the `run` the last answered. Returns how far it is, or what was made. */
export async function setUpPack(installId: number, input: PackSetupInput, run: SetupRun | null = null) {
  return attempt(async () => {
    // A step that stops has made things too: the pages are read again either way.
    try { return await setUpStep(await currentActor(), Number(installId), input, run); } finally { revalidatePath("/", "layout"); }
  });
}

/** Makes the Metrics picked from an installed Pack on New metric, with what a calculated one needs and nothing else. */
export async function pickMetrics(installId: number, keys: string[], again: string[]) {
  return attempt(async () => {
    // A pick that stops has made Metrics too: the pages are read again either way.
    try { return await pickPackMetrics(await currentActor(), Number(installId), keys, again); } finally { revalidatePath("/", "layout"); }
  });
}

/** Takes one step of filling a Set up's Metrics with made-up numbers (spec 0063): the core allows it only in the
 * person's own Practice Workspace. */
export async function fillMadeUpNumbers(installId: number, after: number) {
  return attempt(async () => {
    // A step that stops has written numbers too: the pages are read again either way.
    try { return await fillSetUpNumbers(await currentActor(), Number(installId), Number(after)); } finally { revalidatePath("/", "layout"); }
  });
}
