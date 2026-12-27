// Pick periods (spec 0130): for every Metric of the Feed, the last ended period that is still empty (and, with lookback, the ones before it),
// and how its figure is read. The Feed's Metrics come from "What is filled", every page of GET /api/v1/feed.
@@PERIODS@@
@@REFUSAL@@
const s = $('Settings').first().json;
const FIGURES = @@FIGURES@@;
const FALLBACK = @@FALLBACK@@;
const pages = $('What is filled').all().map((i) => i.json);
checkFeedAnswer(pages);
const metrics = pages.flatMap((p) => (p && p.metrics && Array.isArray(p.metrics.items) ? p.metrics.items : []));
const year = pages.length > 0 && pages[0] ? Number(pages[0].year_start_month) : 1;
const whole = (name, min, max, fallback) => {
  const v = String(s[name] ?? '').trim();
  if (v === '') return fallback;
  if (!/^\d+$/.test(v) || Number(v) < min || Number(v) > max) throw new Error('Settings: ' + name + ' is a whole number from ' + min + ' to ' + max + ', or leave it empty.');
  return Number(v);
};
const picked = pickPeriods(metrics, {
  now: new Date(),
  tz: String(s.timeZone || 'UTC').trim() || 'UTC',
  lookback: whole('lookback', 1, 12, 1),
  closingDays: whole('closingDays', 0, 14, 2),
  yearStartMonth: year >= 1 && year <= 12 ? year : 1,
  figures: FIGURES,
  fallback: FALLBACK,
});
return [{ json: picked }];
