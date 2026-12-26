"use server";
// Server Section (GLOSSARY: Server Section): the buttons of its views. The core checks the person and asks the console,
// which checks their role again and records what was done. A login is not saved here: see the Connect view.
import { notFound, redirect } from "next/navigation";
import { serverAction, type ServerView } from "@ziffr/core/server-section";
import { isDemo } from "@/lib/auth";
import { signedInActor } from "@/lib/installation";

async function run(view: ServerView, action: string, fields: Parameters<typeof serverAction>[2] = {}) {
  const actor = (await isDemo()) ? null : await signedInActor();
  if (!actor) notFound();
  const result = await serverAction(actor, action, fields);
  // A refusal is said by the view itself, which asks again.
  redirect(`${view === "status" ? "/server" : `/server/${view}`}${"notice" in result ? `?done=${result.notice}` : ""}`);
}

const field = (form: FormData, name: string) => String(form.get(name) ?? "").slice(0, 200);

/** Restarts the automation engine. */
export async function restartEngine() { await run("status", "restart-n8n"); }
/** Starts a backup now. */
export async function backUpNow() { await run("backups", "backup-now"); }
/** Asks the operator to restore one backup. */
export async function askRestore(form: FormData) { await run("backups", "restore", { backup: field(form, "backup") }); }
/** Asks the operator for an export of the data. */
export async function askExport() { await run("settings", "export"); }
/** Chooses when updates are installed. */
export async function saveWindow(form: FormData) { await run("settings", "window", { window: field(form, "window") }); }
/** Asks for a call to set one system up. */
export async function askCall(form: FormData) { await run("connect", "call", { system: field(form, "system") }); }
/** Puts a system on the list, or takes it off. */
export async function markSystem(form: FormData) { await run("connect", "mark", { system: field(form, "system"), on: field(form, "on") === "1" }); }
