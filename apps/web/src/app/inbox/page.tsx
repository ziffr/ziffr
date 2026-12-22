// The Inbox (spec 0129; GLOSSARY: Inbox, Practice Workspace): everything a Practice Workspace would send the person, kept here, email and
// chat apart, answered from within. Only in a Practice Workspace, and only for the person it was made for: the core refuses others and
// the page then shows nothing of it. Nothing on this page reaches a real address.
import { notFound } from "next/navigation";
import { hasInbox, listInbox } from "@ziffr/core/practice-inbox";
import { currentActor } from "@/lib/viewer";
import { InboxView } from "./inbox-view";
import { PracticeSamples } from "../connectors/practice-samples";

export default async function InboxPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const [actor, { tab }] = await Promise.all([currentActor(), searchParams]);
  if (!(await hasInbox(actor))) notFound();
  const channel = tab === "chat" ? "chat" : "email";
  const view = await listInbox(actor, channel);
  return (
    <div className="layout-reading space-y-4">
      <h1 className="text-xl font-semibold">Inbox</h1>
      <InboxView channel={channel} view={view} />
      <PracticeSamples />
    </div>
  );
}
