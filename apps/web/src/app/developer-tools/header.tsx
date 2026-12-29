// The head of the Developer section (GLOSSARY: Developer tools): its title, the tabs and the link to the Developer guide.
// The Starter Kits tab is there only for a person who may have Pack Drafts, so nothing promises drafts that are off.
import Link from "next/link";
import { mayHavePackDrafts } from "@ziffr/core/pack-drafts";
import { PageHeader } from "@/components/page-header";
import { isDemo } from "@/lib/auth";
import { currentActor } from "@/lib/viewer";

const DEVELOPER_GUIDE = "https://docs.ziffr.net/packs-and-themes/test-your-pack/";

const TABS = [["assistant", "Connect your assistant", "/developer-tools"], ["design", "Design", "/developer-tools/design"], ["packs", "Starter Kits", "/developer-tools/packs"], ["test", "Test", "/developer-tools/test"]] as const;

/** Title, sub line, guide link and tabs; `at` is the tab shown. */
export async function DeveloperHeader({ at, children }: { at: (typeof TABS)[number][0]; children?: React.ReactNode }) {
  const [actor, demo] = await Promise.all([currentActor(), isDemo()]);
  const drafts = !demo && mayHavePackDrafts(actor);
  return (
    <>
      <PageHeader title="Developer" sub={drafts ? "Connect your assistant, change how widgets look, and build and test Starter Kits." : "Connect your assistant, change how widgets look, and check Starter Kit files."}>
        <div className="flex flex-wrap items-center gap-4">
          <a href={DEVELOPER_GUIDE} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center text-sm text-muted-foreground underline-offset-2 hover:text-foreground hover:underline">Developer guide</a>
          {children}
        </div>
      </PageHeader>
      <nav aria-label="Developer" className="mb-6 flex flex-wrap gap-x-5 border-b border-[var(--border)]">
        {TABS.filter(([key]) => drafts || key !== "packs").map(([key, label, href]) => (
          <Link key={key} href={href} aria-current={key === at ? "page" : undefined}
            className={`-mb-px inline-flex min-h-11 items-center border-b-2 px-1 text-sm ${key === at ? "border-primary font-semibold" : "border-transparent text-muted-foreground hover:text-foreground"}`}>{label}</Link>
        ))}
      </nav>
    </>
  );
}
