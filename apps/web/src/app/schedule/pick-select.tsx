"use client";
// GLOSSARY: Schedule. A select of the Schedule's filters that applies when changed; without scripts the form's Show
// button (drawn by the page inside <noscript>) does the same.
import { NativeSelect } from "@/components/ui/native-select";

/** A select that submits its form as soon as the choice changes. */
export function PickSelect({ id, name, defaultValue, className, children, "aria-label": label }: { id: string; name: string; defaultValue: string; className?: string; children: React.ReactNode; "aria-label"?: string }) {
  return <NativeSelect id={id} aria-label={label} name={name} defaultValue={defaultValue} className={className} onChange={(e) => e.currentTarget.form?.requestSubmit()}>{children}</NativeSelect>;
}
