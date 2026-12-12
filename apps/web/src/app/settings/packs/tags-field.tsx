"use client";
// A Pack's tags (spec 0072, GLOSSARY: Pack Tag, Pack), as Export as Pack and a Pack Draft's "Tell people" ask for them:
// one field, the tags separated by commas. The server tidies and checks them; nothing typed here is trusted.
import { useId } from "react";
import { Input } from "@/components/ui/input";
import { TEXT_FIELD } from "@/app/use-pack/parts";
import { PACK_TAG_LIMITS } from "@ziffr/pack/pack-tag";

/** The Tags field. `problem` holds what the server said against what is typed. */
export function PackTagsField({ value, onChange, problem = [] }: { value: string; onChange: (value: string) => void; problem?: string[] }) {
  const id = useId();
  const { tags, min, max } = PACK_TAG_LIMITS;
  return (
    <div className="phone-fields">
      <label htmlFor={id} className="text-xs font-medium">Tags</label>
      <p id={`${id}-help`} className="text-xs text-muted-foreground">Words people can find the Starter Kit by, if you like: up to {tags}, separated by commas, each {min} to {max} letters, digits, spaces or hyphens.</p>
      <Input id={id} className={`mt-1 ${TEXT_FIELD}`} value={value} maxLength={200} onChange={(e) => onChange(e.target.value)}
        aria-invalid={problem.length > 0} aria-describedby={problem.length ? `${id}-help ${id}-problem` : `${id}-help`} />
      {problem.length > 0 && <p id={`${id}-problem`} role="alert" className="mt-1 text-xs text-destructive">{problem.join(" ")}</p>}
    </div>
  );
}
