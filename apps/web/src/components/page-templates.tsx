// The page templates (spec 0079; design guide, "Page templates"): the common shapes of a screen, so that screens look
// alike and none spaces itself by hand. A template only lays out what it is given: what a person may see is decided by
// the page, through the core, before it gets here.
import { useId } from "react";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent, CardDescription, CardFooter, CardHeader } from "@/components/ui/card";
import { cn } from "@/lib/utils";

/** What every page template takes: the title, a line under it, the page's actions and, two levels down or more, the trail. */
export type PageTemplateProps = {
  title: string;
  sub?: React.ReactNode;
  /** Buttons and links of the whole page; one `default` button at most. */
  actions?: React.ReactNode;
  /** A `Breadcrumb` above the title. */
  trail?: React.ReactNode;
  children: React.ReactNode;
};

function Head({ title, sub, actions, trail }: Omit<PageTemplateProps, "children">) {
  return (
    <>
      {trail && <div className="mb-2">{trail}</div>}
      <PageHeader title={title} sub={sub}>{actions}</PageHeader>
    </>
  );
}

// One column of blocks with the same gap between them; `min-w-0` lets a wide table scroll in its own frame.
const stack = "flex min-w-0 flex-col gap-3";

/** A page that is a list of things: the header, then what narrows the list, then the list or its `Empty` state. */
export function ListPage({ filters, children, ...head }: PageTemplateProps & { /** Search, filters or tabs that act on the list. */ filters?: React.ReactNode }) {
  return (
    <>
      <Head {...head} />
      <div className={stack}>
        {filters && <div className="flex flex-wrap items-center gap-2">{filters}</div>}
        {children}
      </div>
    </>
  );
}

/** A page about one thing: the main column, and an optional aside that stands beside it where there is room and below it where there is not. */
export function DetailPage({ aside, asideLabel, children, ...head }: PageTemplateProps & ({ aside?: undefined; asideLabel?: undefined } | { aside: React.ReactNode; /** Names the aside for screen readers, such as "About this metric". */ asideLabel: string })) {
  return (
    <>
      <Head {...head} />
      <div className="flex flex-wrap items-start gap-3">
        {/* The main column takes nearly all the spare width; the aside drops below once the two no longer fit. */}
        <div className={cn(stack, "flex-[999_1_35rem]")}>{children}</div>
        {aside && <aside aria-label={asideLabel} className={cn(stack, "flex-[1_1_18rem]")}>{aside}</aside>}
      </div>
    </>
  );
}

/** A page that is one form: a narrow column, so lines and fields stay easy to read. */
export function FormPage({ children, ...head }: PageTemplateProps) {
  return (
    <div className="max-w-2xl">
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
