// The browser's side of GET /api/canvas/goals (GLOSSARY: Goals overview and the other Goals widgets): the widgets of a dashboard all ask in the same moment, and
// this gathers their asks into ONE request, so the server works out who may see which Rating once. Each widget gets its own answer or its own failure.

type Waiting = { kind: string; query: string; done: (facts: unknown) => void; fail: (e: Error) => void };

let waiting: Waiting[] = [];

async function send(batch: Waiting[]) {
  try {
    const q = encodeURIComponent(JSON.stringify(batch.map(({ kind, query }) => ({ kind, query }))));
    const res = await fetch(`/api/canvas/goals?q=${q}`, { credentials: "same-origin" });
    if (!res.ok) throw new Error("refused");
    const answers = (await res.json()) as ({ facts: unknown } | { error: string })[];
    batch.forEach((w, i) => {
      const a = answers[i];
      if (a && "facts" in a) w.done(a.facts); else w.fail(new Error("refused"));
    });
  } catch (e) {
    for (const w of batch) w.fail(e instanceof Error ? e : new Error("refused"));
  }
}

/** The facts of one Goals widget (`kind` as stored, `query` as its own route takes it: ids=1,2 or all=1, with scale= or period=); asks made in the same moment travel together. */
export function askGoals<T>(kind: string, query: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    waiting.push({ kind, query, done: (f) => resolve(f as T), fail: reject });
    if (waiting.length === 1) setTimeout(() => { const batch = waiting; waiting = []; void send(batch); }, 0);
  });
}
