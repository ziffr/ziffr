"use client";
// GLOSSARY: Widget, Analysis Canvas. The card every Widget is drawn in: the frame, the title line with room for one button at its end, and the
// body. A View Link's Widget and the answer on the Analysis Canvas both use this one, so an answer looks like the Widget it can become.
import { useRef, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { WidgetScaleProvider, widgetScaleStyle, useMeasuredWidgetScale } from "@/views/widget-scale";

/** A Widget's card: `title` and an optional `action` button on the title line, `children` in the body. Its words and axes grow with its size, as on a dashboard (#763). */
export function WidgetCard({ title, action, showHeader = true, scaled = true, frameClass, titleClass, bodyClass, className, label, children }: {
  title: ReactNode;
  /** One button at the end of the title line (Maximise, Full screen). */
  action?: ReactNode;
  /** False where the card is not a grid cell that can grow (the Analysis Canvas): its words keep their usual size. */
  scaled?: boolean;
  /** False for a note without a heading, which starts with its words. */
  showHeader?: boolean;
  /** Extra classes for the frame itself (a note's colour). */
  frameClass?: string;
  titleClass?: string;
  bodyClass?: string;
  className?: string;
  /** Names the card for a screen reader when it is a region of its own. */
  label?: string;
  children: ReactNode;
}) {
  const card = useRef<HTMLDivElement>(null);
  const measured = useMeasuredWidgetScale(card);
  const scale = scaled ? measured : 1;
  return (
    <div ref={card} style={widgetScaleStyle(scale)} aria-label={label} className={cn("stock flex h-full flex-col overflow-hidden rounded-[var(--radius-card)]", frameClass, className)}>
      <WidgetScaleProvider value={scale}>
        {showHeader && <div className="flex items-center gap-2 px-4 pt-3 pb-1"><span className={cn("widget-text-sm block min-w-0 flex-1 truncate font-semibold max-sm:line-clamp-2 max-sm:whitespace-normal", titleClass)}>{title}</span>{action}</div>}
        <div className={cn("flex min-h-0 flex-1 flex-col gap-1.5 px-4 pb-3", bodyClass)}>{children}</div>
      </WidgetScaleProvider>
    </div>
  );
}
