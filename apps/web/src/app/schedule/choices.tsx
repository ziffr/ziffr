// Choices on the Schedule (GLOSSARY: Schedule): plain links and forms, so the choices stay in the address and the page can
// be linked and needs no script for them. Only the Workflow, the Metric and "Only mine" are in the address.

/** What the address of the Schedule may carry: the Workflow and the Metric, and "0" for Only mine switched off. */
export type Params = { workflow?: string; metric?: string; mine?: string };

/** The address of the Schedule with some choices changed; empty ones are left out. */
export function href(sp: Params, change: Params): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...sp, ...change })) if (v) q.set(k, v);
  const s = q.toString();
  return s ? `/schedule?${s}` : "/schedule";
}
