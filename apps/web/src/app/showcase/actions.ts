"use server";
// Showcase Visit (GLOSSARY: Showcase Visit): the visit's switcher between the made-up people of its own Showcase.
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { switchShowcasePerson } from "@ziffr/core/showcase-visit";
import { SHOWCASE_COOKIE } from "@/lib/auth";
import { WORKSPACE_COOKIE } from "@/lib/viewer";

/** Becomes another made-up person of the same Showcase (the core refuses anyone else) and opens their Workspace. */
export async function switchShowcaseViewer(personId: string): Promise<void> {
  const jar = await cookies();
  const entry = await switchShowcasePerson(jar.get(SHOWCASE_COOKIE)?.value, String(personId));
  const own = { httpOnly: true, sameSite: "lax" as const, path: "/", secure: process.env.NODE_ENV === "production" };
  jar.set(SHOWCASE_COOKIE, entry.secret, { ...own, expires: new Date(entry.expiresAt) });
  jar.set(WORKSPACE_COOKIE, entry.workspaceId, own);
  redirect("/");
}
