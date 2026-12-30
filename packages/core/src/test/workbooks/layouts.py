# The model of a spreadsheet test case (spec 0147): where every number is written, and therefore what the truth is.
# Nothing here reads product code: a truth value is what the generator put into the cell, in Ziffr's units.
import datetime as dt

from writers import Cell, Sheet

D = dt.date
MONTHS = {
    "en": "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec", "de": "Jan Feb Mär Apr Mai Jun Jul Aug Sep Okt Nov Dez",
    "fr": "janv févr mars avr mai juin juil août sept oct nov déc", "es": "ene feb mar abr may jun jul ago sep oct nov dic",
    "it": "gen feb mar apr mag giu lug ago set ott nov dic", "nl": "jan feb mrt apr mei jun jul aug sep okt nov dec",
    "pl": "sty lut mar kwi maj cze lip sie wrz paź lis gru",
}
MONTHS = {k: v.split() for k, v in MONTHS.items()}
DE_LONG = "Januar Februar März April Mai Juni Juli August September Oktober November Dezember".split()


def serial(d):
    return (d - D(1899, 12, 30)).days


def months(y, first, last):
    return [D(y, m, 1) for m in range(first, last + 1)]


def month_end(d):
    return (d.replace(day=28) + dt.timedelta(days=4)).replace(day=1) - dt.timedelta(days=1)


def last_completed(today, length="month"):
    """First day of the newest period that has ended before `today`."""
    if length == "week":
        return today - dt.timedelta(days=today.weekday() + 7)
    if length == "quarter":
        start = D(today.year, (today.month - 1) // 3 * 3 + 1, 1) - dt.timedelta(days=1)
        return D(start.year, (start.month - 1) // 3 * 3 + 1, 1)
    return (today.replace(day=1) - dt.timedelta(days=1)).replace(day=1)


def header(style, period, fiscal_start=None):
    """The header cell of a period, in one of the ways people write dates."""
    y, m = period.year, period.month
    if style == "date":
        return Cell(serial(period), fmt="mmm yy")
    if style == "serial":
        return Cell(serial(period))
    if style == "month_end":
        return Cell(serial(month_end(period)), fmt="dd.mm.yyyy")
    if style == "iso":
        return Cell(period.isoformat())
    if style == "de_long":
        return Cell("%s %d" % (DE_LONG[m - 1], y))
    if style in MONTHS:
        return Cell("%s %s" % (MONTHS[style][m - 1], str(y)[2:] if style in ("de", "fr") else y)) if style != "fr" else Cell("%s-%s" % (MONTHS["fr"][m - 1], str(y)[2:]))
    if style == "kw":
        return Cell("KW %d" % period.isocalendar()[1])
    if style == "quarter":
        return Cell("Q%d %d" % ((m - 1) // 3 + 1, y))
    if style == "fy":
        n = (y - fiscal_start.year) * 12 + m - fiscal_start.month + 1
        return Cell("FY%02d P%02d" % ((fiscal_start.year + 1) % 100, n))
    if style == "mn":
        return Cell("M%d" % m)
    if style == "month_only":
        return Cell(MONTHS["de"][m - 1])
    raise ValueError(style)


def grouped(x, thousands, decimal):
    s = "{:,.2f}".format(abs(x))
    return s.replace(",", "\0").replace(".", decimal).replace("\0", thousands)


def encode(value, kind):
    """(cell, number convention) for a value Ziffr should record as `value`, written the way `kind` says."""
    sign = "-" if value < 0 else ""
    if kind == "typed":
        return Cell(value, fmt="#,##0.00"), None
    if kind == "percent":
        return Cell(round(value / 100, 8), fmt="0.0%"), None
    if kind == "paren_format":
        return Cell(value, fmt="#,##0.00;(#,##0.00)"), None
    if kind == "text_plain":
        return Cell("%.2f" % value), "en"
    texts = {
        "de_text": (sign + grouped(value, ".", ","), "de"), "en_text": (sign + grouped(value, ",", "."), "en"),
        "space_text": (sign + grouped(value, " ", ","), "fr"), "nbsp_text": (sign + grouped(value, "\u00a0", ","), "fr"),
        "apos_text": (sign + grouped(value, "'", "."), "ch"), "eur_text": (sign + grouped(value, ".", ",") + " €", "de"),
        "usd_text": (sign + "$" + grouped(value, ",", "."), "en"), "chf_text": ("CHF " + sign + grouped(value, "'", "."), "ch"),
        "paren_text": ("(%s)" % grouped(value, ".", ",") if value < 0 else grouped(value, ".", ","), "de"),
        "trailing_minus": (grouped(value, ".", ",") + sign, "de"),
    }
    text, style = texts[kind]
    return Cell(text), style


class Entry:
    """One number of one Metric for one period: its cell, the cell that dates it, and whether it is an actual figure."""

    def __init__(self, period, cell, value, date=None, role="actual"):
        self.period, self.cell, self.value, self.date, self.role = period, cell, value, date, role
        self.state = None  # None, or why it is held: broken, formula_without_result, formula_zero, not_a_number, ...
        self.may = False  # True: sending it and holding it are both right (the spec does not settle it)


class Line:
    """One Metric's Place in the model: the cells a person clicks and what is in them."""

    def __init__(self, key, pick_cell, label, settings, suggested):
        self.key, self.pick, self.label, self.settings, self.suggested = key, pick_cell, label, settings, suggested
        self.entries, self.held, self.single_rule = [], None, None


class Case:
    def __init__(self, id, traits=(), today=D(2026, 12, 15), fmt="xlsx", name=None):
        self.id, self.traits, self.today, self.fmt = id, list(traits), today, fmt
        self.name = name or "%s.%s" % (id, "csv" if fmt.startswith("csv") else "xlsx" if fmt == "gsheet" else fmt)
        self.sheets, self.lines, self.metrics, self.recognised, self.external = [], {}, {}, True, False
        self.modified = "%sT08:00:00Z" % today.isoformat()  # When the folder says the file was last changed.

    def sheet(self, name, hidden=False):
        s = Sheet(name)
        s.hidden = hidden
        self.sheets.append(s)
        return s

    def line(self, key, name, label_cell, other=(), suggested=None, **settings):
        base = {"scale": 1, "sign": 1, "percent": False, "periodLength": "month", "actuals": {"kind": "up_to_last_completed"}}
        base.update(settings)
        self.metrics.setdefault(key, {"id": len(self.metrics) + 1, "name": name, "otherNames": list(other)})
        line = Line(key, None, label_cell, base, label_cell.v == name or label_cell.v in other if suggested is None else suggested)
        self.lines[key] = line
        return line


def across(case, sheet, rows, periods, top=0, left=0, style="date", two_row=False, traps=(), number="typed",
           rng=None, fiscal_start=None, scale=1, sign=1, **settings):
<<<<<<< HEAD
    """A row per Metric, a column per period. `rows`: ("section", text), ("title", text[, note]) for a title one column
    left of the labels, ("blank",), ("parent", label) for a figures line that heads the lines below it, or
    (key, label, {name, other, number})."""
=======
    """A row per Metric, a column per period. `rows`: ("section", text) or (key, label, {name, other, number})."""
>>>>>>> origin/main
    cols, c = [], left + 1
    for p in periods:
        cols.append(("period", p, c))
        c += 1
        for trap in [t for t in traps if t[1] == p]:
            cols.append(("trap", trap[0], c))
            c += 1
    head_row = top + (1 if two_row else 0)
    heads = {}
    for kind, what, c in cols:
        if kind == "period":
            h = sheet.set(head_row, c, header("month_only" if two_row else style, what, fiscal_start))
            heads[c] = h
        else:
            sheet.set(head_row, c, what)
    if two_row:
        years = {}
        for kind, what, c in cols:
            if kind == "period":
                years.setdefault(what.year, []).append(c)
        for year, cs in years.items():
            first = sheet.set(top, cs[0], year)
            if cs[-1] > cs[0]:
                sheet.merge(first, 1, cs[-1] - cs[0] + 1)
    r = head_row + 1
    for row in rows:
        if row[0] == "section":
            sheet.set(r, left, row[1])
            r += 1
            continue
<<<<<<< HEAD
        if row[0] == "title":
            sheet.set(r, left - 1, row[1])
            if len(row) > 2:
                sheet.set(r, cols[0][2], row[2])
            r += 1
            continue
        if row[0] == "blank":
            r += 1
            continue
        if row[0] == "parent":
            sheet.set(r, left, row[1])
            for _, _, c in cols:
                sheet.set(r, c, round(c / 100, 2), fmt="0%")
            r += 1
            continue
=======
>>>>>>> origin/main
        key, label = row[0], row[1]
        opts = row[2] if len(row) > 2 else {}
        kind = opts.get("number", number)
        label_cell = sheet.set(r, left, label)
        line = case.line(key, opts.get("name", label), label_cell, opts.get("other", ()), opts.get("suggested"),
                         scale=opts.get("scale", scale), sign=opts.get("sign", sign), percent=kind == "percent", **settings)
        for what_kind, what, c in cols:
            base = round(rng.uniform(1000, 90000), 2) if rng else 1000 + 100 * r + c + 0.5
            if what_kind == "trap":
                sheet.set(r, c, round(base * 7, 2), fmt="#,##0.00")
                continue
            raw = round(base % 90, 2) if kind == "percent" else base
            if opts.get("sign", sign) < 0 or kind in ("paren_format", "paren_text", "trailing_minus"):
                raw = -raw
            cell, convention = encode(raw, kind)
            sheet.set(r, c, cell)
            value = round(raw * opts.get("scale", scale) * opts.get("sign", sign), 6)
            role = "actual" if what <= last_completed(case.today, line.settings["periodLength"]) else "forecast"
            line.entries.append(Entry(what, cell, value, heads[c], role))
            if convention:
                line.settings["numberStyle"] = convention
        actual = [e for e in line.entries if e.role == "actual"]
        line.pick = (actual or line.entries)[-1].cell
        r += 1
    return r


def down(case, sheet, cols, periods, top=0, left=0, style="date", title=None, number="typed", rng=None, **settings):
    """A column per Metric, a row per period. `cols`: (key, header[, {name, other, number}])."""
    if title:
        t = sheet.set(top, left, title)
        if cols:
            sheet.merge(t, 1, len(cols) + 1)
        top += 1
    sheet.set(top, left, "Month")
    dates = []
    for i, p in enumerate(periods):
        dates.append(sheet.set(top + 1 + i, left, header(style, p)))
    for j, col_ in enumerate(cols):
        key, label = col_[0], col_[1]
        opts = col_[2] if len(col_) > 2 else {}
        kind = opts.get("number", number)
        c = left + 1 + j
        line = case.line(key, opts.get("name", label), sheet.set(top, c, label), opts.get("other", ()), opts.get("suggested"),
                         percent=kind == "percent", **settings)
        for i, p in enumerate(periods):
            base = round(rng.uniform(1000, 90000), 2) if rng else 2000 + 100 * c + i + 0.5
            raw = round(base % 90, 2) if kind == "percent" else base
            cell, convention = encode(raw, kind)
            sheet.set(top + 1 + i, c, cell)
            line.entries.append(Entry(p, cell, raw, dates[i], "actual" if p <= last_completed(case.today) else "forecast"))
            if convention:
                line.settings["numberStyle"] = convention
        actual = [e for e in line.entries if e.role == "actual"]
        line.pick = (actual or line.entries)[-1].cell


def single(case, sheet, key, label, r, c, value, date=None, rule=None, style="date", number="typed", **settings):
    """One cell that is overwritten, dated by a cell below it (`date`) or by a rule ("last_completed", "current")."""
    label_cell = sheet.set(r, c, label)
    cell, convention = encode(value, number)
    sheet.set(r, c + 1, cell)
    date_cell = None
    if date:
        sheet.set(r + 1, c, "As of")
        date_cell = sheet.set(r + 1, c + 1, header(style, date))
    line = case.line(key, label, label_cell, **settings)
    line.single_rule = rule
    line.settings["dateRule"] = {"kind": "cell", "cell": date_cell} if date else {"kind": rule}
    if convention:
        line.settings["numberStyle"] = convention
    this = case.today.replace(day=1)
    period = date or (this if rule == "current" else last_completed(case.today))
    line.entries.append(Entry(period, cell, value, date_cell))
    line.pick = cell
    return line
