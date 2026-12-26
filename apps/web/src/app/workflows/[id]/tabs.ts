// The tabs of one Workflow's page (GLOSSARY: Workflow).

/** The tabs, in order; the first is what opens. */
export const TABS = ["steps", "metrics", "runs", "settings"] as const;
export type Tab = (typeof TABS)[number];
/** Each tab's name. */
export const TAB_LABEL: Record<Tab, string> = { steps: "Steps", metrics: "Metrics", runs: "Runs", settings: "Settings" };
/** Whether a value from the address names a tab. */
export const isTab = (v: unknown): v is Tab => TABS.includes(v as Tab);
