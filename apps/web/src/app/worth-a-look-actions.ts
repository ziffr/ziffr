"use server";
// Home's Worth a look (spec 0080, ticket #1674; GLOSSARY: Home, Alert, Target Range): a thin call into the core. The
// browser sends one key, the one the list gave it; the core checks its shape and that it is something this person is
// shown now. A Heads-up's "Not useful" is the existing `markHeadsUpNotUseful`.
import { revalidatePath } from "next/cache";
import { currentActor } from "@/lib/viewer";
import { attempt } from "@/lib/action-result";
import { dismissWorth } from "@ziffr/core/home-worth-a-look";

/** Takes a missed target or a fired Alert off your own Worth a look; a new miss or a new firing shows again. */
export async function dismissWorthALook(key: string) {
  return attempt(async () => {
    await dismissWorth(await currentActor(), key);
    revalidatePath("/");
  });
}
