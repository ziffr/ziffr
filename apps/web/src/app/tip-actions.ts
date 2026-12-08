"use server";
// Tips (spec 0091; GLOSSARY: Tip): the person's own yes or no, from the card on Home or the switch under Your channels.
// A thin call into the core, which takes the Actor, checks both inputs and refuses a yes while Tips are off.
import { revalidatePath } from "next/cache";
import { currentActor } from "@/lib/viewer";
import { attempt } from "@/lib/action-result";
import { setTipChoice, type TipChoiceFrom } from "@ziffr/core/tips";

/** Records your yes or no to Tips. */
export async function chooseTips(wants: boolean, from: TipChoiceFrom) {
  return attempt(async () => {
    await setTipChoice(await currentActor(), wants, from);
    revalidatePath("/");
    revalidatePath("/settings/deliveries");
  });
}
