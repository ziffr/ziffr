// The page templates (spec 0079; design guide, "Page templates"): the common shapes of a screen, so that screens look
// alike and none spaces itself by hand. A template only lays out what it is given: what a person may see is decided by
// the page, through the core, before it gets here.
import { useId } from "react";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent, CardDescription, CardFooter, CardHeader } from "@/components/ui/card";
import { cn } from "@/lib/utils";

/** What every page template takes: the title, a line under it, the page's actions and, two levels down or more, the trail. */
export type PageTemplateProps = {
  title: React.ReactNode;
  sub?: React.ReactNode;
  /** The `sub` is state, a warning or an instruction: it stays on a phone, which otherwise hides it. */
  keepOnPhone?: boolean;
  /** `actions` is only one small button (a menu): on a phone it stays beside the title instead of taking a row of its own. */
  besideTitle?: boolean;
  /** Buttons and links of the whole page; one `default` button at most. */
  actions?: React.ReactNode;
  /** A `Breadcrumb` above the title. */
  trail?: React.ReactNode;
  children: React.ReactNode;
};

function Head({ title, sub, keepOnPhone, actions, trail, besideTitle }: Omit<PageTemplateProps, "children">) {
  return (
    <>
      {trail && <div className="mb-2">{trail}</div>}
      <PageHeader title={title} sub={sub} keepOnPhone={keepOnPhone} besideTitle={besideTitle}>{actions}</PageHeader>
    </>
  );
}

// One column of blocks with the same gap between them; `min-w-0` lets a wide table scroll in its own frame.
const stack = "flex min-w-0 flex-col gap-3";

/** A page that is a list of things: the header, then what narrows the list, then the list or its `Empty` state. It is a reading column; `wide` only where the list is a big table (the Metrics list). */
export function ListPage({ filters, children, wide = false, ...head }: PageTemplateProps & { /** Search, filters or tabs that act on the list. */ filters?: React.ReactNode; /** The shell's full width, for a big table or board. */ wide?: boolean }) {
  return (
    <div className={wide ? "layout-wide" : "layout-reading"}>
      <Head {...head} />
      <div className={stack}>
        {filters && <div className="flex flex-wrap items-center gap-2">{filters}</div>}
        {children}
      </div>
    </div>
  );
}

/** The parts of a detail page that run the whole width, above and below its two columns. */
type DetailPageSlots = {
  /** What stands under the header, over both columns: notices about the thing, then its tabs. */
  above?: React.ReactNode;
  /** The page's one main action, full width above the tab bar of a phone. Hide its copy in `actions` below 768 px. */
  phoneAction?: React.ReactNode;
};

/** A page about one thing: the main column, and an optional aside that stands beside it where there is room and below it where there is not. */
export function DetailPage({ aside, asideLabel, above, phoneAction, children, ...head }: PageTemplateProps & DetailPageSlots & ({ aside?: undefined; asideLabel?: undefined } | { aside: React.ReactNode; /** Names the aside for screen readers, such as "About this metric". */ asideLabel: string })) {
  return (
    <>
      <Head {...head} />
      {above}
      <div className="flex flex-wrap items-start gap-3">
        {/* The main column takes nearly all the spare width; the aside drops below once the two no longer fit. */}
        <div className={cn(stack, "flex-[999_1_35rem]")}>{children}</div>
        {aside && <aside aria-label={asideLabel} className={cn(stack, "flex-[1_1_18rem]")}>{aside}</aside>}
      </div>
      {/* Stays under the thumb while the page scrolls; from 768 px the same action is among `actions`. */}
      {phoneAction && <div className="sticky bottom-[calc(3.25rem+1px+env(safe-area-inset-bottom))] z-20 -mx-4 mt-3 bg-background px-4 py-2 md:hidden [&>button]:h-13 [&>button]:text-base">{phoneAction}</div>}
    </>
  );
}

/** One card of a screen: its heading, what switches or adds to the card beside it, and its content. */
export function PageCard({ title, action, children, className, cardClassName, ...props }: Omit<React.ComponentProps<"section">, "title"> & { title: React.ReactNode; action?: React.ReactNode; /** Classes of the card itself, such as a tinted ground for what waits on someone. */ cardClassName?: string }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className={cn("min-w-0", className)} {...props}>
      <Card className={cn("h-full gap-3", cardClassName)}>
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-(--card-spacing)">
          <h2 id={id} className="text-base leading-snug font-semibold">{title}</h2>
          {action}
        </div>
        <CardContent>{children}</CardContent>
      </Card>
    </section>
  );
}

/**
 * The numbers that matter, first on a screen: one card of up to three `Figure`s. On a phone the first one takes the
 * whole row and its number is the largest.
 */
export function Figures({ children, label }: { children: React.ReactNode; /** Names the group for screen readers. */ label: string }) {
  return (
    <Card role="group" aria-label={label} className="py-0">
      <dl className="grid grid-cols-2 sm:grid-cols-3 sm:divide-x sm:divide-border max-sm:[&>:first-child]:col-span-2 max-sm:[&>:first-child]:border-b max-sm:[&>:first-child_[data-figure]]:text-5xl max-sm:[&>:not(:first-child)_[data-figure]]:text-xl max-sm:[&>:nth-child(3)]:border-l">{children}</dl>
    </Card>
  );
}

/** One cell of `Figures`: what the number is, the number, and a line or two that judge it. */
export function Figure({ label, note, children }: { label: React.ReactNode; note?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1 border-border p-(--card-spacing)">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd data-figure className="text-2xl leading-tight font-bold tracking-tight tabular-nums [overflow-wrap:anywhere] sm:text-3xl">{children}</dd>
      {note && <dd className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">{note}</dd>}
    </div>
  );
}

/** The quiet link at the foot of a card to where all of it is. */
export function CardMore({ href, children }: { href: string; children: React.ReactNode }) {
  return <Link href={href} scroll={false} className="mt-1 inline-flex min-h-8 items-center text-sm font-medium max-md:min-h-11 pointer-coarse:min-h-11">{children}</Link>;
}

/** A page that is one form: the reading column (left-aligned), so lines and fields stay easy to read. `wide` only where the form holds a big table (the Metrics file's preview). */
export function FormPage({ children, wide = false, ...head }: PageTemplateProps & { wide?: boolean }) {
  return (
    <div className={wide ? "layout-wide" : "layout-reading"}>
      <Head {...head} />
      {/* The same larger, stacked fields on a phone as on the Settings pages. */}
      <div className={cn(stack, "phone-fields")}>{children}</div>
    </div>
  );
}

/**
 * One matter on a Settings page, as a card: its heading, a line saying what it changes, the fields, and the Save button
 * in the footer. A section that saves puts the `<form>` around the whole section.
 */
export function SettingsSection({ title, description, footer, children, className, ...props }: Omit<React.ComponentProps<"section">, "title"> & { title: string; description?: React.ReactNode; footer?: React.ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className={cn("min-w-0", className)} {...props}>
      <Card>
        <CardHeader>
          <h2 id={id} className="text-base leading-snug font-semibold">{title}</h2>
          {description && <CardDescription>{description}</CardDescription>}
        </CardHeader>
        <CardContent className="flex flex-col gap-3">{children}</CardContent>
        {footer && <CardFooter className="flex-wrap gap-2">{footer}</CardFooter>}
      </Card>
    </section>
  );
}
