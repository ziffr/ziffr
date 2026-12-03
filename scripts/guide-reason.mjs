// The short reason a change gives when it skips the user guide (ticket #1744): `No guide change: <why>`. It may stand
// in the pull request description or in any commit message of the branch, anywhere on a line, in any case, with at
// least two words. The guide check in CI and in `pnpm precheck` needs it; the docs audit lists it.

/** The first reason `No guide change: <reason>` of 2 or more words in any of the texts, or null. */
export function noGuideReason(...texts) {
  for (const text of texts.flat()) {
    for (const m of (text ?? "").matchAll(/no[- ]guide[- ]change:[ \t]*(.+)$/gim)) {
      const reason = m[1].trim();
      if (reason.split(/\s+/).length >= 2) return reason;
    }
  }
  return null;
}
