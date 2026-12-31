import type { Metadata } from "next";
import { switchableDashboardsOnce } from "@/lib/request-reads";
import { DashboardView } from "@/components/dashboard-view";
import { currentActor } from "@/lib/viewer";

/** The dashboard's name as the page's title, which a browser offers as the name of a saved PDF. Visibility: only a
 * dashboard this person may open is named; any other keeps Ziffr's own title. */
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const id = Number((await params).id);
  const found = (await switchableDashboardsOnce(await currentActor())).find((d) => d.id === id);
  return found ? { title: found.name } : {};
}

export default async function DashboardPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ view?: string; period?: string; numbers?: string }> }) {
  const { view, period, numbers } = await searchParams;
  return <DashboardView id={Number((await params).id)} view={view} period={period} numbers={numbers} />;
}
