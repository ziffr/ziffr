// The words for a Workspace Limit or Metric Pool that is too small for a Starter Kit (GLOSSARY: Workspace Limit, Plan,
// Organisation, Billing Owner; specs 0029, 0068 and 0086). Pure and browser-safe: it is given numbers the person may see.

/** What may be done about a limit: the way to Plan and billing, and who can change the plan when this person cannot. */
export type LimitHelp = { seePlans: boolean; ask: string | null };

/** The limit a set-up runs into, as numbers: the Workspace's own, and the Organisation's Metric Pool where there is one. */
export type LimitFacts = {
  /** The plan's name, or null where the limit has none. */
  planName: string | null;
  workspace: { max: number; count: number } | null;
  pool: { max: number; left: number } | null;
};

const metrics = (n: number) => `${n.toLocaleString("en-US")} Metric${n === 1 ? "" : "s"}`;

/** Which limit is too small for `needs` more Metrics, and by what numbers; the Pool where it has the least room. */
export function tooSmallWords({ planName, workspace, pool }: LimitFacts, needs: number): string {
  const tight = pool && (!workspace || pool.left < workspace.max - workspace.count);
  const holds = tight
    ? `Your Organisation holds ${metrics(pool.max)} in all its Workspaces and has room for ${pool.left.toLocaleString("en-US")} more.`
    : workspace && (planName
      ? `Your ${planName} plan holds ${metrics(workspace.max)} and you have ${workspace.count.toLocaleString("en-US")}.`
      : `The limit is ${metrics(workspace.max)} and you have ${workspace.count.toLocaleString("en-US")}.`);
  const need = `This Starter Kit needs ${needs.toLocaleString("en-US")}.`;
  return holds ? `${holds} ${need}` : need;
}

/** The full Metric Pool's words for someone who may not know how much of it is used: its size and that the kit does not
 * fit, nothing what other Workspaces hold could be worked out from (as `poolRefusal`). */
export function poolFullWords(size: number, needs: number): string {
  return `Your Organisation holds ${metrics(size)} in all its Workspaces and has no room for this Starter Kit. It needs ${needs.toLocaleString("en-US")}.`;
}
