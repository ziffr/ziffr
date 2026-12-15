"use client";
// The list of questions the core gives for the Metrics on the canvas (GLOSSARY: Analysis Canvas, Method), asked again when the canvas
// changes; an older answer that arrives late is dropped. The core names only Metrics this person sees.
import { useEffect, useRef, useState } from "react";
import type { PickerList } from "@ziffr/core/analysis-picker";
import { pickerList } from "@/app/picker-actions";

/** The list for `ids` with the Metric to explain, with a `key` that changes when the canvas does; `failed` when it could not be loaded. */
export function usePickerList(ids: number[], explains: number | null): { list: (PickerList & { key: string }) | null; failed: boolean } {
  const [list, setList] = useState<(PickerList & { key: string }) | null>(null);
  const [failed, setFailed] = useState(false);
  const asked = useRef(0);
  const key = `${ids.join(",")}:${explains ?? ""}`;
  useEffect(() => {
    const n = ++asked.current;
    pickerList(ids, explains).then((l) => { if (n === asked.current) { setList({ ...l, key }); setFailed(false); } }, () => { if (n === asked.current) setFailed(true); });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` is the canvas
  }, [key]);
  return { list, failed };
}
