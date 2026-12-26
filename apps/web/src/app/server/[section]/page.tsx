// Server Section (GLOSSARY: Server Section), its other views. The name is checked against the fixed list.
import { notFound } from "next/navigation";
import { SERVER_VIEWS } from "@ziffr/core/server-section";
import { ServerScreen } from "../screen";

export const dynamic = "force-dynamic";

/** One view of the Server Section. */
export default async function Page({ params, searchParams }: { params: Promise<{ section: string }>; searchParams: Promise<{ done?: string; service?: string }> }) {
  const [{ section }, { done, service }] = await Promise.all([params, searchParams]);
  const view = SERVER_VIEWS.find((v) => v === section && v !== "status");
  if (!view) notFound();
  return <ServerScreen view={view} service={service} done={done} />;
}
