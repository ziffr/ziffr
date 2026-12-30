# Writes a model workbook (cells, merges, hidden lines, looks, formulas with saved results) as .xlsx, .xlsm, .ods, .xls or .csv,
# with fixed bytes. Standard library only, except .xls (xlwt, corpus only). Used by generate.py (spec 0147).
import datetime
import io
import zipfile
from xml.sax.saxutils import escape, quoteattr

ERRORS = {"#REF!": 0x17, "#DIV/0!": 0x07, "#N/A": 0x2A}
BUILTIN = {"General": 0, "0.00": 2, "#,##0": 3, "#,##0.00": 4, "0%": 9}


class Cell:
    """One cell. `f` is a list of text and Cell parts (a reference stays right when lines move)."""

    def __init__(self, v=None, f=None, fmt="General", saved=True, **look):
        self.v, self.f, self.fmt, self.saved, self.look = v, f, fmt, saved, look
        self.sheet, self.r, self.c, self.shared, self.array = None, 0, 0, None, False

    @property
    def a1(self):
        return col(self.c) + str(self.r + 1)


class Sheet:
    def __init__(self, name):
        self.name, self.cells, self.merges, self.cond = name, [], [], []
        self.hidden, self.hidden_rows, self.outline_rows, self.widths = False, set(), set(), {}

    def set(self, r, c, v=None, **kw):
        cell = v if isinstance(v, Cell) else Cell(v, **kw)
        cell.sheet, cell.r, cell.c = self, r, c
        self.cells = [x for x in self.cells if (x.r, x.c) != (r, c)] + [cell]
        return cell

    def get(self, r, c):
        return next((x for x in self.cells if (x.r, x.c) == (r, c)), None)

    def merge(self, first, rows, cols):
        self.merges.append((first, rows, cols))

    def insert(self, axis, at, n):
        """Moves everything at or after line `at` (axis "r" or "c") by n lines."""
        for x in self.cells:
            if getattr(x, axis) >= at:
                setattr(x, axis, getattr(x, axis) + n)
        if axis == "r":
            self.hidden_rows = {r + n if r >= at else r for r in self.hidden_rows}
            self.outline_rows = {r + n if r >= at else r for r in self.outline_rows}
        else:
            self.widths = {(c + n if c >= at else c): w for c, w in self.widths.items()}


def col(c):
    s = ""
    c += 1
    while c:
        c, rem = divmod(c - 1, 26)
        s = chr(65 + rem) + s
    return s


def formula_text(cell, ods=False):
    out = ""
    for part in cell.f:
        if not isinstance(part, Cell):
            out += part
        elif ods:
            out += "[%s.%s]" % ("" if part.sheet is cell.sheet else "$'%s'" % part.sheet.name, part.a1)
        else:
            out += ("" if part.sheet is cell.sheet else "'%s'!" % part.sheet.name.replace("'", "''")) + part.a1
    return out


def _zip(entries, stored_first=False):
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        for i, (name, data) in enumerate(entries):
            info = zipfile.ZipInfo(name, (1980, 1, 1, 0, 0, 0))
            info.compress_type = zipfile.ZIP_STORED if stored_first and i == 0 else zipfile.ZIP_DEFLATED
            z.writestr(info, data)
    return buf.getvalue()


def _text(s):
    return escape(s, {"\n": "&#10;", "\r": "&#13;"})


# --- xlsx / xlsm ---------------------------------------------------------------------------------------------------------

HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
MAIN = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
RELS = "http://schemas.openxmlformats.org/package/2006/relationships"
OFFICE = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"


def xlsx(sheets, macro=False, shared_strings=False, external_link=False):
    fmts, fonts, fills, xfs, strings = [], ["<font><sz val=\"11\"/><name val=\"Calibri\"/></font>"], [
        '<fill><patternFill patternType="none"/></fill>', '<fill><patternFill patternType="gray125"/></fill>'], [(0, 0, 0)], []

    def index(items, item):
        if item not in items:
            items.append(item)
        return items.index(item)

    def style(cell):
        fmt = BUILTIN.get(cell.fmt)
        if fmt is None:
            fmt = 164 + index(fmts, cell.fmt)
        font = fill = 0
        if cell.look.get("strike") or cell.look.get("color"):
            font = index(fonts, "<font>%s<sz val=\"11\"/>%s<name val=\"Calibri\"/></font>" % (
                "<strike/>" if cell.look.get("strike") else "",
                "<color rgb=\"FF%s\"/>" % cell.look["color"] if cell.look.get("color") else ""))
        if cell.look.get("fill"):
            fill = index(fills, '<fill><patternFill patternType="solid"><fgColor rgb="FF%s"/></patternFill></fill>' % cell.look["fill"])
        return index(xfs, (fmt, font, fill))

    parts = []
    for i, sheet in enumerate(sheets):
        rows = {}
        for cell in sheet.cells:
            rows.setdefault(cell.r, []).append(cell)
        xml = [HEAD, '<worksheet xmlns="%s" xmlns:r="%s">' % (MAIN, OFFICE)]
        if sheet.widths:
            xml.append("<cols>%s</cols>" % "".join('<col min="%d" max="%d" width="%s" customWidth="1"%s/>' % (
                c + 1, c + 1, w, ' hidden="1"' if w == 0 else "") for c, w in sorted(sheet.widths.items())))
        xml.append("<sheetData>")
        for r in sorted(set(rows) | sheet.hidden_rows | sheet.outline_rows):
            attrs = (' hidden="1"' if r in sheet.hidden_rows else "") + (' outlineLevel="1"' if r in sheet.outline_rows else "")
            xml.append('<row r="%d"%s>' % (r + 1, attrs))
            for cell in sorted(rows.get(r, []), key=lambda x: x.c):
                if cell.v is None and cell.f is None and not cell.look:
                    continue
                s = style(cell)
                attr = 'r="%s"%s' % (cell.a1, ' s="%d"' % s if s else "")
                f = ""
                if cell.f is not None:
                    if cell.shared and cell.shared[0] is cell:
                        f = '<f t="shared" si="%d" ref="%s:%s">%s</f>' % (cell.shared[2], cell.a1, cell.shared[1].a1, escape(formula_text(cell)))
                    elif cell.shared:
                        f = '<f t="shared" si="%d"/>' % cell.shared[2]
                    elif cell.array:
                        f = '<f t="array" ref="%s">%s</f>' % (cell.a1, escape(formula_text(cell)))
                    else:
                        f = "<f>%s</f>" % escape(formula_text(cell))
                v = cell.v if cell.saved or cell.f is None else None
                if v is None:
                    xml.append("<c %s>%s</c>" % (attr, f))
                elif isinstance(v, str) and v in ERRORS:
                    xml.append('<c %s t="e">%s<v>%s</v></c>' % (attr, f, v))
                elif isinstance(v, str):
                    if f:
                        xml.append('<c %s t="str">%s<v>%s</v></c>' % (attr, f, _text(v)))
                    elif shared_strings:
                        xml.append('<c %s t="s"><v>%d</v></c>' % (attr, index(strings, v)))
                    else:
                        xml.append('<c %s t="inlineStr"><is><t xml:space="preserve">%s</t></is></c>' % (attr, _text(v)))
                else:
                    xml.append("<c %s>%s<v>%r</v></c>" % (attr, f, v))
            xml.append("</row>")
        xml.append("</sheetData>")
        if sheet.merges:
            xml.append('<mergeCells count="%d">%s</mergeCells>' % (len(sheet.merges), "".join(
                '<mergeCell ref="%s:%s%d"/>' % (c.a1, col(c.c + w - 1), c.r + h) for c, h, w in sheet.merges)))
        for first, last in sheet.cond:
            xml.append('<conditionalFormatting sqref="%s:%s"><cfRule type="colorScale" priority="1"><colorScale><cfvo type="min"/><cfvo type="max"/>'
                       '<color rgb="FFF8696B"/><color rgb="FF63BE7B"/></colorScale></cfRule></conditionalFormatting>' % (first.a1, last.a1))
        xml.append("</worksheet>")
        parts.append(("xl/worksheets/sheet%d.xml" % (i + 1), "".join(xml)))

    styles = '%s<styleSheet xmlns="%s"><numFmts count="%d">%s</numFmts><fonts count="%d">%s</fonts><fills count="%d">%s</fills>' \
        '<borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="%d">%s</cellXfs></styleSheet>' % (
            HEAD, MAIN, len(fmts), "".join('<numFmt numFmtId="%d" formatCode=%s/>' % (164 + i, quoteattr(f)) for i, f in enumerate(fmts)),
            len(fonts), "".join(fonts), len(fills), "".join(fills), len(xfs),
            "".join('<xf numFmtId="%d" fontId="%d" fillId="%d" borderId="0" xfId="0" applyNumberFormat="1"/>' % x for x in xfs))
    n = len(sheets)
    workbook = '%s<workbook xmlns="%s" xmlns:r="%s"><sheets>%s</sheets>%s</workbook>' % (
        HEAD, MAIN, OFFICE, "".join('<sheet name=%s sheetId="%d" r:id="rId%d"%s/>' % (
            quoteattr(s.name), i + 1, i + 1, ' state="hidden"' if s.hidden else "") for i, s in enumerate(sheets)),
        '<externalReferences><externalReference r:id="rIdX"/></externalReferences>' if external_link else "")
    rel = lambda i, t, target: '<Relationship Id="%s" Type="%s/%s" Target="%s"/>' % (i, OFFICE, t, target)
    wb_rels = "".join(rel("rId%d" % (i + 1), "worksheet", "worksheets/sheet%d.xml" % (i + 1)) for i in range(n)) + rel("rIdS", "styles", "styles.xml")
    main_type = "application/vnd.ms-excel.sheet.macroEnabled.main+xml" if macro else "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"
    sheet_type = "application/vnd.openxmlformats-officedocument.spreadsheetml."
    types = ['<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>',
             '<Default Extension="xml" ContentType="application/xml"/>', '<Default Extension="bin" ContentType="application/vnd.ms-office.vbaProject"/>',
             '<Override PartName="/xl/workbook.xml" ContentType="%s"/>' % main_type,
             '<Override PartName="/xl/styles.xml" ContentType="%sstyles+xml"/>' % sheet_type]
    types += ['<Override PartName="/xl/worksheets/sheet%d.xml" ContentType="%sworksheet+xml"/>' % (i + 1, sheet_type) for i in range(n)]
    extra = []
    if strings:
        wb_rels += rel("rIdT", "sharedStrings", "sharedStrings.xml")
        types.append('<Override PartName="/xl/sharedStrings.xml" ContentType="%ssharedStrings+xml"/>' % sheet_type)
        extra.append(("xl/sharedStrings.xml", '%s<sst xmlns="%s">%s</sst>' % (HEAD, MAIN, "".join(
            '<si><t xml:space="preserve">%s</t></si>' % _text(s) for s in strings))))
    if macro:
        wb_rels += '<Relationship Id="rIdV" Type="http://schemas.microsoft.com/office/2006/relationships/vbaProject" Target="vbaProject.bin"/>'
        extra.append(("xl/vbaProject.bin", b"not a real macro project"))
    if external_link:
        wb_rels += rel("rIdX", "externalLink", "externalLinks/externalLink1.xml")
        types.append('<Override PartName="/xl/externalLinks/externalLink1.xml" ContentType="%sexternalLink+xml"/>' % sheet_type)
        extra.append(("xl/externalLinks/externalLink1.xml", '%s<externalLink xmlns="%s" xmlns:r="%s"><externalBook r:id="rId1"><sheetNames><sheetName val="Data"/></sheetNames></externalBook></externalLink>' % (HEAD, MAIN, OFFICE)))
        extra.append(("xl/externalLinks/_rels/externalLink1.xml.rels", '%s<Relationships xmlns="%s"><Relationship Id="rId1" Type="%s/externalLinkPath" Target="other-workbook.xlsx" TargetMode="External"/></Relationships>' % (HEAD, RELS, OFFICE)))
    return _zip([
        ("[Content_Types].xml", '%s<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">%s</Types>' % (HEAD, "".join(types))),
        ("_rels/.rels", '%s<Relationships xmlns="%s">%s</Relationships>' % (HEAD, RELS, rel("rId1", "officeDocument", "xl/workbook.xml"))),
        ("xl/workbook.xml", workbook),
        ("xl/_rels/workbook.xml.rels", '%s<Relationships xmlns="%s">%s</Relationships>' % (HEAD, RELS, wb_rels)),
        ("xl/styles.xml", styles),
    ] + parts + extra)


# --- ods -----------------------------------------------------------------------------------------------------------------

def ods(sheets):
    ns = " ".join('xmlns:%s="urn:oasis:names:tc:opendocument:xmlns:%s:1.0"' % (p, n) for p, n in [
        ("office", "office"), ("table", "table"), ("text", "text"), ("of", "of"), ("style", "style")])
    body = []
    for sheet in sheets:
        body.append("<table:table table:name=%s%s>" % (quoteattr(sheet.name), ' table:style-name="hidden"' if sheet.hidden else ""))
        covered = {(c.r + i, c.c + j) for c, h, w in sheet.merges for i in range(h) for j in range(w) if i or j}
        spans = {(c.r, c.c): (h, w) for c, h, w in sheet.merges}
        at = {(x.r, x.c): x for x in sheet.cells}
        for r in range(max([x.r for x in sheet.cells] + [0]) + 1):
            body.append("<table:table-row%s>" % (' table:visibility="collapse"' if r in sheet.hidden_rows else ""))
            for c in range(max([x.c for x in sheet.cells if x.r == r] + [0]) + 1):
                cell = at.get((r, c))
                if (r, c) in covered:
                    body.append("<table:covered-table-cell/>")
                    continue
                span = ' table:number-rows-spanned="%d" table:number-columns-spanned="%d"' % spans[(r, c)] if (r, c) in spans else ""
                if cell is None or (cell.v is None and cell.f is None):
                    body.append("<table:table-cell%s/>" % span)
                    continue
                f = ' table:formula=%s' % quoteattr("of:=" + formula_text(cell, True)) if cell.f is not None else ""
                if isinstance(cell.v, str):
                    body.append('<table:table-cell office:value-type="string"%s%s><text:p>%s</text:p></table:table-cell>' % (f, span, _text(cell.v)))
                elif "yy" in cell.fmt:
                    day = (datetime.date(1899, 12, 30) + datetime.timedelta(days=cell.v)).isoformat()
                    body.append('<table:table-cell office:value-type="date" office:date-value="%s"%s%s><text:p>%s</text:p></table:table-cell>' % (day, f, span, day))
                elif "%" in cell.fmt:
                    body.append('<table:table-cell office:value-type="percentage" office:value="%r"%s%s/>' % (cell.v, f, span))
                else:
                    body.append('<table:table-cell office:value-type="float" office:value="%r"%s%s><text:p>%r</text:p></table:table-cell>' % (cell.v, f, span, cell.v))
            body.append("</table:table-row>")
        body.append("</table:table>")
    content = '%s<office:document-content %s office:version="1.2"><office:automatic-styles><style:style style:name="hidden" style:family="table">' \
        '<style:table-properties table:display="false"/></style:style></office:automatic-styles><office:body><office:spreadsheet>%s</office:spreadsheet></office:body></office:document-content>' % (HEAD, ns, "".join(body))
    mime = "application/vnd.oasis.opendocument.spreadsheet"
    manifest = '%s<manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" manifest:version="1.2">' \
        '<manifest:file-entry manifest:full-path="/" manifest:media-type="%s"/><manifest:file-entry manifest:full-path="content.xml" manifest:media-type="text/xml"/></manifest:manifest>' % (HEAD, mime)
    styles = '%s<office:document-styles %s office:version="1.2"/>' % (HEAD, ns)
    manifest = manifest.replace("</manifest:manifest>", '<manifest:file-entry manifest:full-path="styles.xml" manifest:media-type="text/xml"/></manifest:manifest>')
    return _zip([("mimetype", mime), ("content.xml", content), ("styles.xml", styles), ("META-INF/manifest.xml", manifest)], stored_first=True)


# --- xls, csv ------------------------------------------------------------------------------------------------------------

def xls(sheets):
    """BIFF8 through xlwt; None where xlwt is not installed (the committed file is then kept)."""
    try:
        import xlwt
    except ImportError:
        return None
    book = xlwt.Workbook(encoding="utf-8")
    for sheet in sheets:
        ws = book.add_sheet(sheet.name, cell_overwrite_ok=True)
        ws.visibility = 1 if sheet.hidden else 0
        covered = {(c.r + i, c.c + j) for c, h, w in sheet.merges for i in range(h) for j in range(w)}
        for c, h, w in sheet.merges:
            ws.write_merge(c.r, c.r + h - 1, c.c, c.c + w - 1, c.v)
        for cell in sheet.cells:
            if cell.v is None or (cell.r, cell.c) in covered:
                continue
            style = xlwt.XFStyle()
            style.num_format_str = cell.fmt
            ws.write(cell.r, cell.c, cell.v, style)
        for r in sheet.hidden_rows:
            ws.row(r).hidden = True
    buf = io.BytesIO()
    book.save(buf)
    return buf.getvalue()


def csv(sheets, encoding="utf-8"):
    """One tab, semicolon separated; numbers as the text the cell holds (decimal comma)."""
    sheet = sheets[0]
    at = {(x.r, x.c): x for x in sheet.cells}

    def show(cell):
        if cell is None or cell.v is None:
            return ""
        s = cell.v if isinstance(cell.v, str) else ("%r" % cell.v).replace(".", ",")
        return '"%s"' % s.replace('"', '""') if any(ch in s for ch in ';"\n') else s

    width = max(x.c for x in sheet.cells) + 1
    lines = [";".join(show(at.get((r, c))) for c in range(width)) for r in range(max(x.r for x in sheet.cells) + 1)]
    return ("\r\n".join(lines) + "\r\n").encode(encoding)
