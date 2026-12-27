/**
 * The Shares a Kit Solution proposes among what it makes (GLOSSARY: Kit Solution, Share, Position), worked out from the
 * file and the roles chosen, before anything exists. Nothing is shared unless the person installing ticks it.
 *
 * No database here: the screen uses it to list the boxes and the core uses it again to decide which ticks count.
 */

/** What one entry or Dashboard Template of a Kit Workspace gives to whom, by Position keys. */
export type SolutionGrant = {
  object: "metric" | "dashboard"; key: string; name: string; repeat: string | null;
  editors: string[]; viewers: string[];
  /** The Positions that submit it; `typed` false when the Pack says the number comes from elsewhere. */
  submitters: string[]; typed: boolean;
  /** The Repeats that need at least one line for it to be made at all. */
  needs: string[];
};

/** One Dashboard or Workflow Template of a Kit Workspace, with what each Position gets to do when it is made. */
export type SolutionTemplate = {
  kind: "dashboard" | "workflow"; key: string; name: string; repeat: string | null;
  /** Per Position key, its places in words. */
  places: Record<string, string[]>;
};

/** The templates made: the only one of its scope (the whole set, or one Repeat), else the one chosen, if any. `chosen`
 * holds "kind:key". */
export function pickedSolutionTemplates<T extends { kind: string; key: string; repeat: string | null }>(templates: readonly T[], chosen: ReadonlySet<string>): T[] {
  return templates.filter((t) => chosen.has(`${t.kind}:${t.key}`) || templates.filter((x) => x.kind === t.kind && x.repeat === t.repeat).length === 1);
}

/** One Share a person installing may tick. `id` matches the one the set-up itself proposes. */
export type SolutionShare = {
  id: string; object: "metric" | "dashboard"; item: string; person: string; role: "viewer" | "editor";
  /** It may show the person more than they submit themselves. */
  showsMore: boolean;
  /** Whether the box starts ticked: only a Viewer who sees no more, or who keeps sight of a number not asked of them. */
  suggested: boolean;
};

/** A line's name as the set-up keeps it. */
const spaced = (name: string) => name.trim().replace(/\s+/g, " ");

type Fills = { position: string; people: string[] }[];

/** The proposed Shares of one Kit Workspace. The installer owns everything, so never one with them. */
export function proposedSolutionShares(
  workspace: { positions: { key: string; repeat: string | null }[]; grants: SolutionGrant[] },
  people: Fills, lines: { repeat: string; name: string; people?: Fills }[], installer: string,
): SolutionShare[] {
  const repeatOf = new Map(workspace.positions.map((p) => [p.key, p.repeat]));
  const of = (fills: Fills | undefined, key: string) => (fills ?? []).filter((f) => f.position === key).flatMap((f) => f.people);
  const holders = (keys: string[], line: (typeof lines)[number] | null) => [...new Set(keys.flatMap((key) => {
    if (!repeatOf.has(key)) return [];
    const repeat = repeatOf.get(key)!;
    if (repeat === null) return of(people, key);
    // From outside the Repeat, every line's.
    return (line?.repeat === repeat ? [line] : lines.filter((l) => l.repeat === repeat)).flatMap((l) => of(l.people, key));
  }))];
  const shares = new Map<string, SolutionShare>();
  for (const object of ["metric", "dashboard"] as const) {
    for (const g of workspace.grants.filter((x) => x.object === object && x.needs.every((r) => lines.some((l) => l.repeat === r)))) {
      for (const line of g.repeat === null ? [null] : lines.filter((l) => l.repeat === g.repeat)) {
        const item = line ? `${g.name}, ${spaced(line.name)}` : g.name;
        const submits = new Set(holders(g.submitters, line));
        const propose = (role: SolutionShare["role"], person: string, keeps: boolean) => {
          const one = `${object} ${g.key} ${line ? spaced(line.name) : ""} ${person}`;
          if (person === installer || shares.has(one)) return;
          const showsMore = keeps || !(object === "metric" && g.typed && submits.has(person));
          shares.set(one, { id: JSON.stringify([object, g.key, line ? spaced(line.name) : "", person, role]), object, item, person, role, showsMore, suggested: role === "viewer" && (keeps || !showsMore) });
        };
        for (const person of holders(g.editors, line)) propose("editor", person, false);
        for (const person of holders(g.viewers, line)) propose("viewer", person, false);
        if (object === "metric" && !g.typed) for (const person of submits) propose("viewer", person, true);
      }
    }
  }
  return [...shares.values()];
}
