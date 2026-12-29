// GLOSSARY: none (a layout block, spec 0055). A wide table that becomes a card list below 640 px: the header stays for
// screen readers only, each row is a card and each cell a part of it, so both widths show the same rows and words from
// one markup. A page puts the name first and marks with `max-sm:hidden` what the card leaves out; `max-sm:order-*`
// moves a fact up. Its own classes come last, so they win over these.
import * as React from "react";
import { Table, TableBody, TableCell, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";

/** The table of a card list. */
export function CardTable({ className, ...props }: React.ComponentProps<typeof Table>) {
  return <Table className={cn("max-sm:block", className)} {...props} />;
}

/** The column headings, which a phone does not draw. */
export function CardHeader({ className, ...props }: React.ComponentProps<typeof TableHeader>) {
  return <TableHeader className={cn("max-sm:sr-only", className)} {...props} />;
}

/** The rows. */
export function CardBody({ className, ...props }: React.ComponentProps<typeof TableBody>) {
  return <TableBody className={cn("max-sm:block", className)} {...props} />;
}

/** One row: on a phone a card whose facts wrap under the name. */
export function CardRow({ className, ...props }: React.ComponentProps<typeof TableRow>) {
  return <TableRow className={cn("max-sm:flex max-sm:flex-wrap max-sm:items-baseline max-sm:gap-x-3 max-sm:gap-y-1 max-sm:px-4 max-sm:py-3", className)} {...props} />;
}

/** One fact of a row. `lead` is the name: the card's first line, over its whole width. An empty fact takes no room. */
export function CardCell({ className, lead = false, ...props }: React.ComponentProps<typeof TableCell> & { lead?: boolean }) {
  return <TableCell className={cn("max-sm:block max-sm:min-w-0 max-sm:p-0 max-sm:empty:hidden", lead && "max-sm:order-first max-sm:w-full", className)} {...props} />;
}
