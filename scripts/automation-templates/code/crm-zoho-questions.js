// Zoho CRM: the two COQL questions, written here from the dates the node "Week" worked out and the stage names of the
// Settings. Only checked words go into a question: nothing typed into the Settings is put in as it is.
const s = $('Settings').first().json;
const week = $('Week').first().json;
const WORD = /^[\p{L}\p{N} _&.\/()-]{1,60}$/u;
const stages = (value, where, fallback) => {
  const v = String(value ?? '').trim();
  const list = (v === '' || v.startsWith('REPLACE-WITH-') ? fallback : v).split(',').map((x) => x.trim()).filter(Boolean);
  for (const x of list) if (!WORD.test(x)) throw new Error('Settings: ' + where + ' is a list of stage names separated by commas (letters, digits and spaces).');
  return list;
};
const won = stages(s.wonStages, 'wonStages', 'Closed Won');
const lost = stages(s.lostStages, 'lostStages', 'Closed Lost,Closed Lost to Competition');
const quoted = (list) => list.map((x) => "'" + x + "'").join(', ');
const currency = String(s.currency ?? '').trim().replace(/^REPLACE-WITH-[\s\S]*/, '');
if (currency !== '' && !/^[A-Za-z]{3}$/.test(currency)) throw new Error('Settings: currency is the three letters of the currency your deals are in, such as EUR, or empty when your Zoho has one currency.');
const group = currency === '' ? 'Owner' : 'Owner, Currency';
const sums = 'select ' + group + ', SUM(Amount), COUNT(Amount) from Deals where ';
// Zoho's COQL takes a range only as "between 'from' and 'to'"; two comparisons joined by and are a syntax error there.
const between = (to) => "(Closing_Date between '" + week.quarterFirst + "' and '" + week[to] + "')";
return [{ json: {
  won: sums + '(Stage in (' + quoted(won) + ')) and ' + between('wonLast') + ' group by ' + group,
  open: sums + '(Stage not in (' + quoted([...won, ...lost]) + ')) and ' + between('quarterLast') + ' group by ' + group,
} }];
