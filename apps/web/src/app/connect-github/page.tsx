// "Connect your GitHub repository" (spec 0144; GLOSSARY: Starter Kit, Workspace, Feed Key): the GitHub repository
// Starter Kit on one page. Only an Owner or Admin; never in the demo. The browser gets the repository name, the kit's
// number names, the room as counts and links into GitHub; no value and no key until the person asks for one.
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { githubConnectState } from "@ziffr/core/github-connect";
import { trialEnded } from "@ziffr/core/trials";
import { PageHeader } from "@/components/page-header";
import { AskAnOwner } from "@/app/use-pack/ask-owner";
import { isDemo } from "@/lib/auth";
import { currentActor } from "@/lib/viewer";
import { ConnectGithub } from "./connect";

export const metadata: Metadata = { title: "Connect your GitHub repository" };

export default async function ConnectGithubPage({ searchParams }: { searchParams: Promise<{ new?: string }> }) {
  if (await isDemo()) notFound();
  const actor = await currentActor();
  if (await trialEnded(actor.workspaceId)) redirect("/");
  if (actor.role !== "owner" && actor.role !== "admin") return <AskAnOwner />;
  const another = (await searchParams).new === "1";
  const state = await githubConnectState(actor);
  return (
    <>
      <PageHeader title="Connect your GitHub repository" keepOnPhone sub="Three steps. After that your numbers arrive every day by themselves." />
      <ConnectGithub key={`${actor.workspaceId}-${another}`} workspaceId={actor.workspaceId} state={another ? { ...state, repository: null, connected: null } : state} />
    </>
  );
}
