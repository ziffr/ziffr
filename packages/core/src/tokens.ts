// Which Tokens count (GLOSSARY: Token, Stand-in). A stand-in's own Token counts only while that person is
// still the stand-in on the submitter's Token, and until it expires. A person may hold several Tokens on one Metric: their
// own, and one for each person they stand in for. Pure.

/** The parts of a Token that decide whether it counts. */
export type TokenRow = { metric_id: number; submitter_id: string; stand_in_id?: string | null; stands_in_for?: string | null; expires_at?: string | null };

/** Whether a Token counts today: always for a submitter's own; for a stand-in's, only while they still stand in and it has not expired. */
export function tokenValid(t: TokenRow, all: TokenRow[], today = new Date().toISOString().slice(0, 10)) {
  if (!t.stands_in_for) return true;
  if (t.expires_at && t.expires_at < today) return false;
  return all.some((x) => x.metric_id === t.metric_id && x.submitter_id === t.stands_in_for && !x.stands_in_for && x.stand_in_id === t.submitter_id);
}

/** Of one person's valid Tokens on one Metric, the one to act with when nothing names whom the value is for: their own,
 * else their Stand-in Token when they stand in for one person only. With several people there is no telling whose value
 * it is, so none: the link or the reply to a request says it. */
export function oneToken<T extends TokenRow>(mine: T[]): T | undefined {
  const own = mine.find((t) => !t.stands_in_for);
  if (own) return own;
  return new Set(mine.map((t) => t.stands_in_for)).size === 1 ? mine[0] : undefined;
}

/** `oneToken` among all the Tokens of one Metric: the person's, counting only the valid ones. */
export function usableToken<T extends TokenRow>(all: T[], person: string, today?: string): T | undefined {
  return oneToken(all.filter((t) => t.submitter_id === person && tokenValid(t, all, today)));
}
