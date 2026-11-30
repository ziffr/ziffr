import { DashboardView } from "@/components/dashboard-view";

export default async function DashboardPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ view?: string; period?: string }> }) {
  const { view, period } = await searchParams;
  return <DashboardView id={Number((await params).id)} view={view} period={period} />;
}
