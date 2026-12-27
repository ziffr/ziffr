// Every page of one Dashboard (GLOSSARY: Dashboard, Starter Kit): closed while a Locked Kit holds it.
import { lockedBoardPage } from "@/components/locked-kit";
import { currentActor } from "@/lib/viewer";

/** Shows the closed page instead of the Dashboard's own pages while a Locked Kit holds it. */
export default async function DashboardLayout({ children, params }: { children: React.ReactNode; params: Promise<{ id: string }> }) {
  return (await lockedBoardPage(await currentActor(), "dashboard", Number((await params).id))) ?? children;
}
