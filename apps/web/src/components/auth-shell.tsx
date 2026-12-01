// The frame of the signed-out pages (GLOSSARY: Workspace, Invitation): sign-in, starting a workspace or a trial, an
// invitation. One calm column in the look of ziffr.net (#759): the Ziffr wordmark, a card with the page's form, and at
// most one small line below it. It holds no data of anyone: the wordmark is fixed artwork and the words are the same for
// everybody, so nothing here depends on who is asking.
import { Wordmark } from "@/components/wordmark";
import { cn } from "@/lib/utils";

/** The column around a signed-out page: the wordmark, its content in a card, what sits below the card (`below`, such as
 * the demo link) and, last, a page footer (`footer`, such as the legal links of hosted Ziffr, #760). */
export function AuthShell({ children, below, footer, className }: { children: React.ReactNode; below?: React.ReactNode; footer?: React.ReactNode; className?: string }) {
  return (
    // The plain shell's header leaves its own wordmark out on a page with this frame (data-auth-shell): it stands once.
    <div data-auth-shell className={cn("mx-auto w-full max-w-md pt-2 sm:pt-10", className)}>
      <Wordmark className="mb-6 h-11" />
      <div className="rounded-[var(--radius-card)] border border-border bg-card p-6 text-card-foreground shadow-[var(--shadow-card)] sm:p-8">{children}</div>
      {below && <div className="mt-6 text-center text-sm text-muted-foreground">{below}</div>}
      {footer && <footer className="mt-10 text-center text-xs text-muted-foreground">{footer}</footer>}
    </div>
  );
}

/** The heading of the card: what this page is, and one line under it. */
export function AuthHeading({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <header className="mb-6">
      <h1 className="text-[length:var(--text-2xl)] leading-tight">{title}</h1>
      {children && <p className="mt-2 text-sm text-muted-foreground">{children}</p>}
    </header>
  );
}

/** A refusal or notice above the form, announced to screen readers. */
export function AuthNotice({ children }: { children: React.ReactNode }) {
  return <p role="alert" className="mb-6 rounded-[var(--radius-control)] border border-destructive p-3 text-sm">{children}</p>;
}
