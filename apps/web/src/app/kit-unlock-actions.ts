"use server";
// Entering an Unlock Code (GLOSSARY: Unlock Code, Locked Kit): a thin call into ee/kit-unlock, which checks who may
// enter it, that the kit is installed here and that the code is genuine. The browser names only the kit and the code.
import { revalidatePath } from "next/cache";
import { attempt } from "@/lib/action-result";
import { currentActor } from "@/lib/viewer";
import { isDemo } from "@/lib/auth";
import { Forbidden } from "@ziffr/core/actor";
import { demoReadOnlyWords } from "@ziffr/core/demo";
import { enterUnlockCode } from "@ziffr/ee-kit-unlock";

/** Unlocks an installed kit with a code; answers the code's last day (null: none). */
export async function enterKitCode(kitId: string, code: string) {
  return attempt(async () => {
    if (await isDemo()) throw new Forbidden(demoReadOnlyWords());
    const { endsOn } = await enterUnlockCode(await currentActor(), String(kitId), String(code).slice(0, 2000));
    revalidatePath("/", "layout");
    return { endsOn };
  });
}
