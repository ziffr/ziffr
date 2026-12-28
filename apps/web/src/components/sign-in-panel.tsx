// The sign-in page of hosted Ziffr (GLOSSARY: Ziffr Cloud): the form in one column and, beside it on a wide screen or
// below it on a phone, a dark panel with example screens. Everything in the panel is made up and fixed, the same for
// everybody, so nothing of anyone reaches the browser; the pictures are public files (public/signin). The Admin Address has
// the same two columns with a panel of words only.
import { LegalFooter } from "@/components/legal-footer";
import { GuideLink } from "@/components/nav-parts";
import { Wordmark } from "@/components/wordmark";
import { guideHref } from "@/lib/user-guide";

const FOOT_LINK = "inline-flex min-h-11 items-center underline-offset-4 hover:text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-ring md:min-h-0";
const SHADOW = "shadow-[0_18px_48px_-12px_rgb(0_0_0/0.65)]";

/** The two columns around the form (`children`). `data-auth-split` tells the plain shell to leave its header, its legal
 * footer and its column out (layout.tsx): this page has its own, and runs edge to edge. */
export function SignInSplit({ children, admin = false }: { children: React.ReactNode; admin?: boolean }) {
  return (
    <div data-auth-split className="grid grid-cols-[minmax(0,1fr)] lg:min-h-screen lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
      <div className="flex min-h-[35rem] flex-col gap-8 p-5 lg:px-12 lg:py-8">
        <div className="flex items-center gap-2 self-start">
          <Wordmark className="h-7" />
          {admin && <span className="text-xl text-muted-foreground">Admin</span>}
        </div>
        <div className="m-auto w-full max-w-[22.5rem] [&_button[type=submit]]:min-h-12 [&_header_h1]:text-[length:var(--text-3xl)] [&_header_p]:text-base [&_input]:min-h-12 [&_input]:bg-card">{children}</div>
        <div className="flex flex-wrap items-center gap-x-4 text-sm text-muted-foreground">
          {!admin && <GuideLink href={guideHref()} className={FOOT_LINK}>User guide</GuideLink>}
          <LegalFooter className="p-0 text-sm sm:px-0 md:py-0 [&_nav]:justify-start" />
        </div>
      </div>
      {admin ? <AdminPanel /> : <Panel />}
    </div>
  );
}

/** The panel at the Admin Address: what these pages are for, in words. */
function AdminPanel() {
  return (
    <section aria-labelledby="sign-in-panel" className="flex flex-col justify-center bg-sidebar px-5 py-8 text-sidebar-foreground lg:px-14 lg:py-12">
      <div className="mx-auto w-full max-w-2xl">
        <h2 id="sign-in-panel" className="text-balance text-[length:var(--text-2xl)] font-semibold leading-tight tracking-tight lg:text-4xl">Run your Ziffr.</h2>
        <p className="mt-2 text-sidebar-primary">Plans, people and settings for this Installation.</p>
      </div>
    </section>
  );
}

/** What Ziffr does, shown: a dashboard, a slide made from it and a question with its reply. */
function Panel() {
  return (
    <section aria-labelledby="sign-in-panel" className="flex flex-col justify-center overflow-clip bg-sidebar px-5 py-8 text-sidebar-foreground lg:px-14 lg:py-12">
      <div className="mx-auto w-full max-w-2xl">
        <h2 id="sign-in-panel" className="text-balance text-[length:var(--text-2xl)] font-semibold leading-tight tracking-tight lg:text-4xl">Ready before the meeting.</h2>
        <p className="mt-2 text-sidebar-primary">Ziffr asks for the numbers, keeps the record and fills the slides.</p>
        <div className="relative mt-6 aspect-[10/8]">
          {/* Lazy and low priority: the form is drawn and usable before any picture arrives. */}
          {/* eslint-disable-next-line @next/next/no-img-element -- fixed public files, already sized */}
          <img src="/signin/dashboard.webp" alt="A sales dashboard with example figures" width={1200} height={750} loading="lazy" decoding="async" fetchPriority="low" className={`absolute left-0 top-0 h-auto w-full rounded-[var(--radius-card)] ${SHADOW}`} />
          {/* eslint-disable-next-line @next/next/no-img-element -- fixed public files, already sized */}
          <img src="/signin/slide.webp" alt="A forecast meeting slide with example figures" width={880} height={495} loading="lazy" decoding="async" fetchPriority="low" className={`absolute bottom-0 right-0 h-auto w-2/3 rounded-[var(--radius-card)] ${SHADOW}`} />
          <div className={`absolute bottom-[4%] left-0 grid w-[31%] min-w-32 gap-2 rounded-[var(--radius-card)] bg-card p-3 text-xs leading-snug text-card-foreground sm:text-sm ${SHADOW}`}>
            <p className="rounded-[var(--radius-control)] bg-muted p-2">How many deals did you win in November?</p>
            <p className="justify-self-end rounded-[var(--radius-control)] bg-primary px-3 py-1 text-xl font-semibold text-primary-foreground">33</p>
            <p className="justify-self-start rounded-full bg-[var(--good-ground)] px-3 text-[var(--good)]">Saved</p>
          </div>
        </div>
      </div>
    </section>
  );
}
