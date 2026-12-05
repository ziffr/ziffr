"use server";
// Upload a License (spec 0087 ticket 3; GLOSSARY: License, Installation Admin): a thin call into the core, which checks that the
// person is an Installation Admin and verifies the file. The answer travels in the address as a short code, never the file's
// words; anyone who may not gets "not found".
import { revalidatePath } from "next/cache";
import { notFound, redirect } from "next/navigation";
import { Forbidden } from "@ziffr/core/actor";
import { StaleSecondFactor } from "@ziffr/core/installation-admins";
import { installLicense } from "@ziffr/core/license";
import { MAX_FILE_CHARS } from "@ziffr/core/license-format";
import { installationActor } from "@/lib/installation";

const PAGE = "/installation/license";

/** Installs the License typed in or uploaded as a file, then returns to the page with what happened. */
export async function uploadLicense(form: FormData): Promise<void> {
  const actor = await installationActor();
  if (!actor) notFound();
  // Text or a file; either is cut at a size no License reaches before the core looks at it.
  const file = form.get("file");
  let text = "";
  if (file instanceof File && file.size > 0) {
    if (file.size > MAX_FILE_CHARS * 2) redirect(`${PAGE}?r=too_large`);
    text = await file.text();
  } else {
    const typed = form.get("text");
    text = typeof typed === "string" ? typed : "";
  }
  if (!text.trim()) redirect(`${PAGE}?r=empty`);
  let result: string;
  try {
    const done = await installLicense(actor, text.slice(0, MAX_FILE_CHARS + 1));
    result = done.ok ? done.outcome : done.code;
  } catch (e) {
    // A code older than 10 minutes (an Installation Admin already): say what to do, not "Not found" (spec 0084 B5).
    if (e instanceof StaleSecondFactor) redirect(`${PAGE}?r=stale`);
    if (e instanceof Forbidden) notFound();
    console.error("A License could not be installed:", e);
    result = "failed";
  }
  revalidatePath(PAGE);
  redirect(`${PAGE}?r=${result}`);
}
