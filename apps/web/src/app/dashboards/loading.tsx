import { Bone, Loading } from "@/components/skeleton";

export default function DashboardsLoading() {
  return (
    <Loading label="Loading dashboard">
      <Bone className="mb-2 h-9 w-56" />
      <Bone className="mb-4 h-5 w-72 max-w-full" />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => <div key={i} className="stock h-40 rounded-[var(--radius-card)]" />)}
        <div className="stock h-56 rounded-[var(--radius-card)] sm:col-span-2" />
        <div className="stock h-56 rounded-[var(--radius-card)] sm:col-span-2" />
      </div>
    </Loading>
  );
}
