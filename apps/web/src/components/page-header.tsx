import { cn } from "@/lib/utils";
import { TrailName } from "@/components/page-trail";
export function PageHeader({ title, sub, keepOnPhone, children, besideTitle }: { title: React.ReactNode; sub?: React.ReactNode; /** The `sub` carries state, a warning or an instruction: it stays on a phone. Otherwise a phone hides it (docs/guides/phone-screens.md). */ keepOnPhone?: boolean; children?: React.ReactNode; /** Only one small button (a ⋯ menu): on a phone it stays beside the title instead of taking a row of its own. */ besideTitle?: boolean }) {
  return (
    <div className={cn("mb-5 flex flex-wrap items-start justify-between gap-x-4 gap-y-3", besideTitle && "max-sm:flex-nowrap max-sm:items-start")}>
      <div className="min-w-0">
        {typeof title === "string" && <TrailName name={title} />}
        <h1 className="text-[length:var(--text-xl)] leading-tight [overflow-wrap:anywhere] sm:text-[length:var(--text-2xl)]">{title}</h1>
        {sub && <p className={cn("mt-1 max-w-[62ch] text-muted-foreground", !keepOnPhone && "max-sm:hidden")}>{sub}</p>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}
