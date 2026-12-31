"use client";
// Which figures of a file are actual rather than planned (spec 0147; GLOSSARY: Place in a file).
import type { PlaceSettings } from "@ziffr/core/spreadsheet-source";
import { PHONE_BUTTON } from "@/app/setup/phone";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CARD } from "./shared";

/** The choice between the three actuals rules. */
export function ActualsChoice({ kind, picking, words, onWords, onLine, onRule }: {
  kind: PlaceSettings["actuals"]["kind"];
  picking: boolean;
  words: string;
  onWords: (words: string) => void;
  onLine: () => void;
  onRule: (rule: PlaceSettings["actuals"]) => void;
}) {
  const list = words.split(",").map((w) => w.trim()).filter(Boolean);
  return (
    <fieldset className={CARD}>
      <legend className="sr-only">Which figures are actual</legend>
      <p className="font-medium" aria-hidden="true">Which figures are actual, not planned?</p>
      <div className="flex flex-wrap gap-2">
        <Button type="button" className={`${PHONE_BUTTON} h-auto min-h-11 whitespace-normal py-2`} variant={kind === "up_to_last_completed" ? "default" : "outline"} aria-pressed={kind === "up_to_last_completed"} data-testid="spreadsheet-actuals" data-kind="up_to_last_completed" onClick={() => onRule({ kind: "up_to_last_completed" })}>Everything up to the last finished period</Button>
        <Button type="button" className={`${PHONE_BUTTON} h-auto min-h-11 whitespace-normal py-2`} variant={kind === "header_words" ? "default" : "outline"} aria-pressed={kind === "header_words"} data-testid="spreadsheet-actuals" data-kind="header_words" onClick={() => onRule({ kind: "header_words", words: list })}>Columns headed with a word</Button>
        <Button type="button" className={`${PHONE_BUTTON} h-auto min-h-11 whitespace-normal py-2`} variant={picking || kind === "flag_line" ? "default" : "outline"} aria-pressed={picking || kind === "flag_line"} data-testid="spreadsheet-actuals" data-kind="flag_line" onClick={onLine}>A line marks them</Button>
      </div>
      <label className="flex flex-col gap-1 text-sm">
        The word that means actual
        <Input className="h-11 max-w-60 text-base" value={words} onChange={(e) => onWords(e.target.value)} />
      </label>
      {picking && <p role="status" className="text-sm font-medium">Now tap a cell of the line that says it, in the file below.</p>}
    </fieldset>
  );
}
