// The one-line reason a pull request gives when it skips the user guide with the label `no-guide-change` (ticket #1744):
// a line of the description starting `No guide change:`. The guide check in CI needs it; the docs audit lists it.

/** The reason in a pull request description, or null when there is no line `No guide change: <reason>` with words in it. */
export function noGuideReason(body) {
  const m = /^\s*no[- ]guide[- ]change:[ \t]*(.+)$/im.exec(body ?? "");
  const reason = m?.[1].trim();
  return reason && reason.split(/\s+/).length >= 3 ? reason : null;
}
