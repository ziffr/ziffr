// Upload a Showcase File in the browser (GLOSSARY: Showcase File, Showcase Builder, Showcase Partner; spec 0101 ticket 13, decision 43).
// Only a person of a Showcase Partner sees it; the Showcases offered are the Partner's own, read through the core for the signed-in
// person. The file is checked and stored by the core, never by this page.
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { listShowcasesWithQuota } from "@ziffr/core/showcase-api";
import { partnerSeatsOf } from "@ziffr/core/showcase-partner-page";
import { ShowcaseRefused } from "@ziffr/core/showcase-switch";
import { PageHeader } from "@/components/page-header";
import { partnerActor } from "@/lib/showcase-partner";
import { UploadForm } from "./upload-form";

export const dynamic = "force-dynamic";
/** Not for a search engine. */
export const metadata: Metadata = { title: "Upload a Showcase File", robots: { index: false, follow: false } };

/** The page. */
export default async function UploadScreen({ searchParams }: { searchParams: Promise<{ partner?: string }> }) {
  const q = await searchParams;
  const me = await partnerActor(null);
  if (!me) redirect("/login?next=/showcase/partner/upload");
  const seats = await partnerSeatsOf(me).catch(() => []);
  const seat = seats.find((s) => s.partner.id === q.partner) ?? seats[0];
  if (!seat) notFound();
  const actor = (await partnerActor(seat.partner.id))!;
  let names: string[];
  try {
    names = (await listShowcasesWithQuota(actor)).showcases.map((s) => s.name);
  } catch (e) {
    if (e instanceof ShowcaseRefused) return <PageHeader title="Upload a Showcase File" sub={e.message} keepOnPhone />;
    throw e;
  }
  const back = `/showcase/partner${seats.length > 1 ? `?partner=${seat.partner.id}` : ""}`;
  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-6">
      <PageHeader title="Upload a Showcase File" sub={`For ${seat.partner.name}. Check first, then build.`} keepOnPhone />
      <Link href={back} className="mb-4 inline-flex min-h-11 items-center text-sm underline underline-offset-2 md:min-h-8">Back to your Showcases</Link>
      {names.length === 0 ? <p className="text-sm text-muted-foreground">You have no Showcase yet. Make one with the Showcase command, then come back.</p> : <UploadForm partner={seat.partner.id} showcases={names} />}
    </div>
  );
}
