// The head of the Developer section (GLOSSARY: Developer tools): its title, the four tabs and the link to the Developer guide.
import Link from "next/link";
import { PageHeader } from "@/components/page-header";

const DEVELOPER_GUIDE = "https://docs.ziffr.net/packs-and-themes/test-your-pack/";

const TABS = [["design", "Design", "/developer-tools"], ["packs", "Starter Kits", "/developer-tools/packs"], ["test", "Test", "/developer-tools/test"], ["connect", "Connect", "/developer-tools/connect"]] as const;

/** Title, sub line, guide link and tabs; `at` is the tab shown. */
export function DeveloperHeader({ at, children }: { at: (typeof TABS)[number][0]; children?: React.ReactNode }) {
  return (
    <>
      <PageHeader title="Developer" sub="Change how widgets look, build Starter Kits, and test them before anyone else sees them.">
        <div className="flex flex-wrap items-center gap-4">
          <a href={DEVELOPER_GUIDE} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center text-sm text-muted-foreground underline-offset-2 hover:text-foreground hover:underline">Developer guide</a>
          {children}
        </div>
      </PageHeader>
      <nav aria-label="Developer" className="mb-6 flex flex-wrap gap-x-5 border-b border-[var(--border)]">
        {TABS.map(([key, label, href]) => (
          <Link key={key} href={href} aria-current={key === at ? "page" : undefined}
            className={`-mb-px inline-flex min-h-11 items-center border-b-2 px-1 text-sm ${key === at ? "border-primary font-semibold" : "border-transparent text-muted-foreground hover:text-foreground"}`}>{label}</Link>
        ))}
      </nav>
    </>
  );
}
