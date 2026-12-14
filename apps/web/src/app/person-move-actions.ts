"use server";
// Reading a Person Move back (GLOSSARY: Person Move): two steps, both for the signed-in person alone. The first checks the
// file and reports what would be made here, writing nothing; the second needs the digest of the file, so only the
// unchanged file is read (that is not proof that anyone looked at the report). Alerts arrive paused; nothing is sent.
import { Forbidden } from "@ziffr/core/actor";
import { PERSON_MOVE_LIMITS } from "@ziffr/pack/person-move";
import { AlertNotPausedError } from "@ziffr/core/workspace-import-after";
import { PersonMoveRefused, PersonMoveSignInTooOld, importPersonMove, previewPersonMove, type PersonMoveReport } from "@ziffr/core/person-move";
import { isDemo, personFor, sessionUser } from "@/lib/auth";
import { sessionStartedAt } from "@/lib/session-start";

export type PersonMoveAnswer = { ok: true; report: PersonMoveReport; made?: { deliveryPreferences: number; alerts: number; refused: number } } | { ok: false; message: string };

/** The file's text, sent by the page; a missing or too large one is refused before it is read. */
function fileOf(form: FormData): string | PersonMoveAnswer {
  const t = form.get("text");
  if (typeof t !== "string" || !t) return { ok: false, message: "Choose your Person Move file first." };
  if (t.length > PERSON_MOVE_LIMITS.fileBytes) return { ok: false, message: "That file is too large to be a Person Move." };
  return t;
}

async function run(form: FormData, confirm: string | null): Promise<PersonMoveAnswer> {
  if (await isDemo()) return { ok: false, message: "The demo has no account to read a file into." };
  const user = await sessionUser();
  if (!user) return { ok: false, message: "Sign in first." };
  const text = fileOf(form);
  if (typeof text !== "string") return text;
  try {
    const me = { personId: await personFor(user) };
    const options = { sessionStartedAt: await sessionStartedAt() };
    if (confirm === null) return { ok: true, report: await previewPersonMove(me, text, options) };
    const done = await importPersonMove(me, text, { ...options, confirm });
    return { ok: true, report: done.report, made: done.made };
  } catch (e) {
    if (e instanceof PersonMoveSignInTooOld || e instanceof PersonMoveRefused) return { ok: false, message: e.message };
    if (e instanceof AlertNotPausedError) return { ok: false, message: e.message };
    if (e instanceof Forbidden) return { ok: false, message: "Ziffr cannot read this file into your account." };
    return { ok: false, message: "Ziffr could not read your file. Try again." };
  }
}

/** The dry run: what reading the file would do. Writes nothing. */
export async function previewPersonMoveAction(_: PersonMoveAnswer | null, form: FormData): Promise<PersonMoveAnswer> {
  return run(form, null);
}
/** Reads the file back, after the person confirmed; the digest of the file is sent along. */
export async function importPersonMoveAction(_: PersonMoveAnswer | null, form: FormData): Promise<PersonMoveAnswer> {
  const confirm = form.get("confirm");
  return typeof confirm === "string" ? run(form, confirm) : { ok: false, message: "Check the report first." };
}
