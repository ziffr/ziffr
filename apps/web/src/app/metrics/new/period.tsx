"use client";
// "How often" on New metric, shared with "Who sends it" (GLOSSARY: Metric, Automation Template): until the person has chosen
// a period themselves, choosing a template may set it to what the template needs. Posts the `period` field.
import { createContext, useContext, useMemo, useState } from "react";
import { NativeSelect } from "@/components/ui/native-select";
import { PeriodOptions } from "@/components/period-options";

/** The form's period: whether the person chose it, and `suggest` to set it without counting as their choice. */
export type FormPeriod = { period: string; chosen: boolean; choose: (period: string) => void; suggest: (period: string) => void };

const Context = createContext<FormPeriod>({ period: "month", chosen: false, choose: () => {}, suggest: () => {} });

/** The form's period, shared by the fields inside. */
export const useFormPeriod = () => useContext(Context);

/** Holds the period for the form, starting with `initial`. */
export function PeriodProvider({ initial, children }: { initial: string; children: React.ReactNode }) {
  const [state, setState] = useState({ period: initial, chosen: false });
  const value = useMemo(() => ({
    ...state,
    choose: (period: string) => setState({ period, chosen: true }),
    suggest: (period: string) => setState((s) => ({ ...s, period })),
  }), [state]);
  return <Context value={value}>{children}</Context>;
}

/** The "How often" select. */
export function PeriodField() {
  const { period, choose } = useFormPeriod();
  return (
    <NativeSelect name="period" value={period} onChange={(e) => choose(e.target.value)} className="w-full">
      <PeriodOptions />
    </NativeSelect>
  );
}
