// List the cells: one request per cell or range of the Settings node. The address is built here from checked parts only.
const settings = $('Settings').first().json;
@@HELPERS@@
const lines = cellLines(settings);
const good = lines.filter((l) => !l.why);
if (!good.length) throw new Error('None of the cell lines in the Settings node can be read. ' + lines.map((l) => l.slug + ': ' + l.why).join('; '));
let file = String(settings.@@ID@@ ?? '').trim();
const link = /\/spreadsheets\/(?:u\/\d+\/)?d\/([A-Za-z0-9_-]+)/.exec(file);
if (link) file = link[1];
// An Excel workbook may also be named by its link, as Microsoft's share token ("u!" and the link in base64url).
if (file.startsWith('REPLACE-') || !/^([A-Za-z0-9!_-]{10,200}|u![A-Za-z0-9_-]{10,1400})$/.test(file)) throw new Error('Fill in @@ID@@ in the Settings node.');
return good.flatMap((l) => l.refs.map((ref) => {
  const tab = ref.tab.replace(/'/g, "''");
  return { json: { slug: l.slug, url: @@URL@@ } };
}));
