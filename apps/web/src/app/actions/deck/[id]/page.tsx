// The Send screen (GLOSSARY: Deck Mail): where a person looks at a mail of a deck an assistant prepared, and sends or
// declines it. Only the person it was prepared for; anyone else, and anything missing, is the same "not found".
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { formatDate } from "@ziffr/core/format";
import { getDeckMail, type DeckMail } from "@ziffr/core/deck-mails";
import { safeBack } from "@/components/back-link";
import { DeckMailButtons } from "@/components/deck-mail-buttons";
import { PageHeader } from "@/components/page-header";
import { deckFileName, deckPdfName } from "@/decks/file/file-name";
import { currentActor } from "@/lib/viewer";

// Never cached: it shows the mail as it stands now.
export const dynamic = "force-dynamic";

const CLOSED: Record<Exclude<DeckMail["status"], "open">, string> = {
  sending: "This is being sent.",
  sent: "This was sent.",
  failed: "This could not be sent, or may not arrive. Ask the assistant to prepare it again.",
  declined: "You declined this.",
  expired: "This was not sent within a day. Ask the assistant to prepare it again.",
};

export default async function DeckMailPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ back?: string | string[] }> }) {
  const actor = await currentActor();
  const mail = await getDeckMail(actor, Number((await params).id));
  if (!mail) notFound();
  const { back } = await searchParams;
  return (
    <div className="mx-auto max-w-3xl">
      <Link href={safeBack(back) ?? "/schedule"} className="mb-3 inline-flex min-h-11 items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" /> Schedule</Link>
      <PageHeader title="Send this deck?" keepOnPhone sub="An assistant or program prepared this. Nothing is sent until you press Send." />
      <div className="stock space-y-4 rounded-[var(--radius-card)] p-5">
        <dl className="grid gap-x-4 gap-y-1 text-sm sm:grid-cols-[max-content_1fr] max-sm:[&>dd]:mb-2">
          <dt className="text-muted-foreground">To</dt><dd className="break-all font-medium">{mail.recipient}</dd>
          <dt className="text-muted-foreground">Deck</dt><dd className="break-words"><Link href={`/decks/${mail.deck.id}`} className="underline max-sm:flex max-sm:min-h-11 max-sm:items-center">{mail.deck.name}</Link></dd>
          <dt className="text-muted-foreground">File</dt><dd className="[overflow-wrap:anywhere]">{mail.format === "pdf" ? deckPdfName(mail.deck.name) : deckFileName(mail.deck.name, "powerpoint")} ({mail.format === "pdf" ? "PDF" : "PowerPoint"}, with what you may see when it is sent)</dd>
          <dt className="text-muted-foreground">From</dt><dd>Ziffr, with your name. Replies go to you. The words are fixed.</dd>
          <dt className="text-muted-foreground">Prepared by</dt><dd>{mail.preparedBy ?? "an assistant or program that is no longer connected"}</dd>
          <dt className="text-muted-foreground">Can be sent until</dt><dd>{formatDate(mail.expiresAt)}</dd>
        </dl>
        <DeckMailButtons id={mail.id} approved={mail.approved} closed={mail.status === "open" ? null : CLOSED[mail.status]} />
      </div>
    </div>
  );
}
