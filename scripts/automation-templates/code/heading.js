// The heading of a Task: its text when that is one short line, else its Metric and period (else the first line, cut).
const textLines = (d) => String(d.text || d.title || '').replace(/\r\n?|[\u2028\u2029]/g, '\n').trim().split('\n');
const cutTo = (s, max) => (Array.from(s).length > max ? Array.from(s).slice(0, max - 1).join('') + '…' : s);
const headingOf = (d) => {
  const lines = textLines(d);
  if (lines.length === 1 && Array.from(lines[0]).length <= 100) return lines[0] || String(d.ref);
  if (d.metric && d.metric.name) return cutTo(d.metric.name + (d.period_label ? ', ' + d.period_label : ''), 200);
  return cutTo(lines[0], 100);
};
// The whole text, when the heading does not already say all of it.
const bodyOf = (d) => (textLines(d).join('\n') === headingOf(d) ? [] : textLines(d));