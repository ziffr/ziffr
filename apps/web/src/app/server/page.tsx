// Server Section (GLOSSARY: Server Section), its first view: what runs on this server. Not found where the server is
// not managed; the core decides who sees it.
import { ServerScreen } from "./screen";

export const dynamic = "force-dynamic";

/** The server's status. */
export default async function Page({ searchParams }: { searchParams: Promise<{ done?: string }> }) {
  const { done } = await searchParams;
  return <ServerScreen view="status" done={done} />;
}
