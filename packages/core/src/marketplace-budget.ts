// How much this server process fetches from the Marketplace for what Ziffr shows of it (Marketplace, Starter Kit):
// a few at once with a bounded queue, and so many in an hour for one Workspace and for all.

/** The limits of one kind of fetching. */
export type FetchLimits = { atOnce: number; waiting: number; fetchesAnHour: number; fetchesAWorkspace: number };

/** One count of fetches, apart from every other. */
export function fetchBudget(limits: FetchLimits) {
  const waiting: (() => void)[] = [];
  let running = 0;
  // One hour's fetches, of all and by Workspace. Only an allowed fetch adds a Workspace, so it holds at most
  // `fetchesAnHour` of them, and the whole of it starts afresh with the next hour.
  const freshHour = (from: number) => ({ from, fetches: 0, by: new Map<string, number>() });
  let hour = freshHour(0);
  return {
    /** Forgets the hour's count; for tests. */
    reset(): void {
      hour = freshHour(0);
    },
    queueFull: (): boolean => running >= limits.atOnce && waiting.length >= limits.waiting,
    /** Runs `work` when one of the few places is free. Asked only while the queue is not full. */
    async inTurn<T>(work: () => Promise<T>): Promise<T> {
      if (running < limits.atOnce) running++;
      else await new Promise<void>((go) => waiting.push(go));
      try {
        return await work();
      } finally {
        // The place passes straight to the next one waiting.
        const next = waiting.shift();
        if (next) next();
        else running--;
      }
    },
    /** Counts one fetch against the Workspace that asks first, or refuses it. */
    mayFetch(workspaceId: string): boolean {
      const now = Date.now();
      if (now - hour.from >= 60 * 60 * 1000) hour = freshHour(now);
      const own = hour.by.get(workspaceId) ?? 0;
      if (hour.fetches >= limits.fetchesAnHour || own >= limits.fetchesAWorkspace) return false;
      hour.fetches++;
      hour.by.set(workspaceId, own + 1);
      return true;
    },
  };
}
