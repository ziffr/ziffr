// ServiceNow (Aggregate API): one question for each different count or average the jobs of "Pick periods" need; "Read totals" asks each
// as GET /api/now/stats/<table>, so ServiceNow does the counting and no record or name is ever read.
// A Metric's figure text is data and never gets into an encoded query: a job carries only a figure name of this template's own table and,
// for one assignment group, a sys_id that table checked as 32 characters 0-9 and a-f (it is checked again here, since "^" joins the
// conditions of an encoded query). Everything else in a question is fixed words and days the period helper worked out.
// ServiceNow reads the dates of a query in the time zone of the user that asks. The guide has that user set to GMT, so the first and last
// instant of a period in the time zone of the Settings are written here in UTC.
const s = $('Settings').first().json;
const picked = $('Pick periods').first().json;
@@CHECK@@
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const tz = String(s.timeZone || 'UTC').trim() || 'UTC';
// The instant a calendar day begins in the Settings' time zone, written as ServiceNow writes a GMT date and time.
const startOfDay = (day) => {
  if (!DAY.test(String(day))) throw new Error('A period of Pick periods is not written as days. No question was asked.');
  const clock = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const offset = (at) => {
    const p = Object.fromEntries(clock.formatToParts(new Date(at)).map((x) => [x.type, x.value]));
    return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute, +p.second) - at;
  };
  const [y, m, d] = day.split('-').map(Number);
  const wall = Date.UTC(y, m - 1, d);
  const utc = new Date(wall - offset(wall - offset(wall))).toISOString();
  return "javascript:gs.dateGenerate('" + utc.slice(0, 10) + "','" + utc.slice(11, 19) + "')";
};
const nextDay = (day) => new Date(Date.parse(day + 'T00:00:00Z') + 86400000).toISOString().slice(0, 10);
const during = (field, j) => [field + '>=' + startOfDay(j.from), field + '<' + startOfDay(nextDay(j.to))];
const RESOLUTION = ['task.sys_class_name=incident', 'sla.target=resolution'];
// Per figure: the table, the field an assignment group is matched on, what every record of it must be ("base"), and what the period adds.
const incident = (when) => ({ table: 'incident', group: 'assignment_group', base: [], when });
const sla = (breached) => ({ table: 'task_sla', group: 'task.assignment_group', base: RESOLUTION, when: (j) => ['stage=completed', 'has_breached=' + breached, ...during('end_time', j)] });
const ASKS = {
  'incidents-opened': incident((j) => during('opened_at', j)),
  'incidents-resolved': incident((j) => during('resolved_at', j)),
  'incidents-open': incident(() => ['active=true', 'resolved_atISEMPTY']),
  'incidents-open-high': incident(() => ['active=true', 'resolved_atISEMPTY', 'priorityIN1,2']),
  'resolve-hours': { ...incident((j) => during('resolved_at', j)), avg: 'calendar_stc' },
  'sla-met': sla('false'),
  'sla-breached': sla('true'),
  'requests-opened': { table: 'sc_req_item', group: 'assignment_group', base: [], when: (j) => during('opened_at', j) },
  'requests-closed': { table: 'sc_req_item', group: 'assignment_group', base: [], when: (j) => during('closed_at', j) },
  'changes-closed': { table: 'change_request', group: 'assignment_group', base: [], when: (j) => during('closed_at', j) },
};
const path = (table, conditions, avg) => table + '?sysparm_count=true' + (avg ? '&sysparm_avg_fields=' + avg : '') + (conditions.length ? '&sysparm_query=' + encodeURIComponent(conditions.join('^')) : '');
// ServiceNow leaves out a condition it does not know and answers for everything. So each date field of a figure is first asked something
// with only one right answer: nothing is from before 1971, and something is from 1971 on.
const EARLY = '1971-01-01';
const DATE_FIELD = /^([a-z_]+)>=javascript:/;
const asked = new Map();
const put = (q) => { asked.set(q, { key: q, path: q }); return q; };
const jobs = [];
for (const j of picked.jobs) {
  const spec = Object.prototype.hasOwnProperty.call(ASKS, j.figure.name) ? ASKS[j.figure.name] : null;
  if (!spec) throw new Error('A figure of Pick periods is not one this template asks for. No question was asked.');
  const group = j.figure.args.group;
  if (group !== undefined && !/^[0-9a-f]{32}$/.test(group)) throw new Error('An assignment group is not a sys_id of 32 characters. No question was asked.');
  const scope = [...spec.base, ...(group === undefined ? [] : [spec.group + '=' + group])];
  const when = spec.when(j);
  const q = put(path(spec.table, [...scope, ...when], spec.avg));
  // "Seen": does this login see any such record at all, whenever it was? It tells a true 0 from a missing right or a wrong sys_id.
  const seen = put(path(spec.table, scope));
  const checks = [];
  for (const field of new Set(when.map((c) => (DATE_FIELD.exec(c) || [])[1]).filter(Boolean))) {
    checks.push({ want: 'none', field, key: put(path(spec.table, [...scope, field + '<' + startOfDay(EARLY)])) });
    checks.push({ want: 'some', field, key: put(path(spec.table, [...scope, field + '>=' + startOfDay(EARLY)])) });
  }
  // An SLA figure counts only resolution SLAs: a target that does not exist must match nothing.
  if (scope.includes(RESOLUTION[1])) checks.push({ want: 'none', field: 'sla.target', key: put(path(spec.table, scope.map((c) => (c === RESOLUTION[1] ? 'sla.target=ziffr_no_such_target' : c)))) });
  jobs.push({ metric: j.metric, period: j.period, name: j.figure.name, note: j.note || '', ask: q, seen, checks });
}
if (asked.size === 0) return [{ json: { idle: true, key: 'idle', path: path('incident', ['sys_idISEMPTY']), jobs } }];
return [...asked.values()].map((q, i) => ({ json: i === 0 ? { ...q, jobs } : q }));
