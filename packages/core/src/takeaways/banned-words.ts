// The statistics words no Takeaway, Heads-up or plain-words guide text may hold (GLOSSARY: Takeaway, Heads-up; spec 0109, "The banned-word test"):
// data, read by one test (banned-words.test.ts) so the several local lists of the Method tests have one place. Each entry names a word a
// non-analyst would have to look up, or one that reads as luck; the pattern is matched case-insensitively against the text shown.
// English only so far; a second language brings a list of its own here and the same test reads it.

/** The banned words: the term as the failure message prints it, the pattern that finds it, and `inGuides: false` for a claim word that is fine in the guides' prose (they explain it). */
export const BANNED_WORDS: readonly { term: string; pattern: RegExp; inGuides?: false }[] = [
  { term: "significant / significance", pattern: /\bsignifican(t|ce|tly)\b/i },
  { term: "statistically", pattern: /\bstatistical(ly)?\b/i },
  { term: "p-value", pattern: /\bp[- ]?values?\b/i },
  { term: "confidence", pattern: /\bconfiden(ce|t|tly)\b/i },
  { term: "chance (as what makes a pattern)", pattern: /\bchance\b/i },
  { term: "luck", pattern: /\b(luck|lucky)\b/i },
  { term: "random", pattern: /\brandom(ly|ness)?\b/i },
  { term: "noise", pattern: /\bnoise\b|\bnoisy\b/i },
  { term: "residual", pattern: /\bresiduals?\b/i },
  { term: "coefficient", pattern: /\bcoefficients?\b/i },
  { term: "standard deviation", pattern: /\bstandard deviations?\b/i },
  { term: "variance", pattern: /\bvariance\b/i },
  { term: "hypothesis", pattern: /\bhypothes[ie]s\b/i },
  { term: "null", pattern: /\bnull\b/i },
  { term: "regression", pattern: /\bregression\b/i },
  { term: "r²", pattern: /r²|\br2\b/i },
  { term: "sigma", pattern: /\bsigma\b|σ/i },
  { term: "z-score", pattern: /\bz[- ]scores?\b/i },
  { term: "autocorrelation", pattern: /\bautocorrelat/i },
  { term: "heteroscedasticity", pattern: /\bheterosced/i },
  { term: "stationarity", pattern: /\bstationar/i },
  { term: "the claim words (proves, caused, because, due to)", pattern: /\b(proves?|proved|caused?|causes|because|due to)\b/i, inGuides: false },
];
