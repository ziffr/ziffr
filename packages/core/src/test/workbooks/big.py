# The large workbooks of spec 0147: full-size finance files (many tabs, years of months, subtotals, sections, plan and
# variance columns, journals, notes) with several traps at once, each with a damaged and rearranged next month.
# As in cases.py, the truth is what the generator put into the cell; formula results are computed here, so that a real
# application that calculates them again arrives at the same figures.
import datetime as dt
import random

from layouts import D, Case, Entry, header, last_completed, months, serial
from writers import Cell, Sheet

V1, V2 = D(2026, 12, 15), D(2027, 1, 12)


class BigSheet(Sheet):
    """A tab with tens of thousands of cells: cells are found by their position instead of searched for."""

    def __init__(self, name):
        self._at = {}
        super().__init__(name)

    @property
    def cells(self):
        return list(self._at.values())

    @cells.setter
    def cells(self, _):
        self._at = {}

    def set(self, r, c, v=None, **kw):
        cell = v if isinstance(v, Cell) else Cell(v, **kw)
        cell.sheet, cell.r, cell.c = self, r, c
        self._at[(r, c)] = cell
        return cell

    def get(self, r, c):
        return self._at.get((r, c))


WORDS = {
    "en": dict(actual="Actual", plan="Plan", var="Var.", varp="Var. %", ytd="YTD", total="Total", fc="FC", budget="Budget",
               prior="Prior year", account="Account", position="Line item", notes="Notes", date="Date", text="Text",
               amount="Amount", month="Month", asof="As of", journal="Journal", cover="Cover", summary="Summary",
               quarter="Q%d", unit="all figures in EUR", kunit="all figures in TEUR"),
    "de": dict(actual="Ist", plan="Plan", var="Abw.", varp="Abw. %", ytd="kumuliert", total="Gesamt", fc="Prognose",
               budget="Budget", prior="Vorjahr", account="Konto", position="Position", notes="Hinweise", date="Datum",
               text="Buchungstext", amount="Betrag", month="Monat", asof="Stand", journal="Buchungen", cover="Deckblatt",
               summary="Übersicht", quarter="Q%d", unit="Angaben in EUR", kunit="Angaben in TEUR"),
}

SECTIONS = {
    "en": [("Sales", ["Salaries", "Travel", "Commissions", "Training"]),
           ("Marketing", ["Salaries", "Travel", "Advertising", "Events", "Agencies"]),
           ("Engineering", ["Salaries", "Travel", "Cloud hosting", "Licences", "Hardware"]),
           ("Operations", ["Rent", "Utilities", "Insurance", "Maintenance", "Shipping"]),
           ("Administration", ["Legal fees", "Audit", "Consulting", "Bank charges", "Office supplies"]),
           ("People", ["Recruiting", "Benefits", "Catering", "Relocation"])],
    "de": [("Vertrieb", ["Gehälter", "Reisekosten", "Provisionen", "Fortbildung"]),
           ("Marketing", ["Gehälter", "Reisekosten", "Werbung", "Messen", "Agenturen"]),
           ("Entwicklung", ["Gehälter", "Reisekosten", "Cloud-Hosting", "Lizenzen", "Hardware"]),
           ("Betrieb", ["Miete", "Energie", "Versicherungen", "Instandhaltung", "Fracht"]),
           ("Verwaltung", ["Rechtsberatung", "Prüfungskosten", "Beratung", "Bankgebühren", "Bürobedarf"]),
           ("Personal", ["Personalsuche", "Sozialleistungen", "Verpflegung", "Umzugskosten"])],
}


class Book:
    """One version of a large workbook under construction."""

    def __init__(self, o, version):
        self.o, self.version = o, version
        self.lang = o.get("lang", "en")
        self.w = WORDS[self.lang]
        today = V2 if version == 2 else V1
        name = o["names"][version - 1]
        fmt = "xlsm" if name.endswith(".xlsm") else "gsheet" if o.get("shared") else "xlsx"
        self.case = Case(o["id"], ["big"], today=today, fmt=fmt, name=name)
        self.done = last_completed(today)
        self.damage = o.get("damage", {}) if version == 2 else {}
        self.move = o.get("move", {}) if version == 2 else {}

    def sheet(self, name, hidden=False):
        s = BigSheet(self.move.get("rename_tab", {}).get(name, name))
        s.hidden = hidden
        self.case.sheets.append(s)
        return s

    def figure(self, key, period, percent=False):
        """The same figure in every version, except where version 2 corrects it."""
        rnd = random.Random("%s|%s|%s" % (self.o["id"], key, period.isoformat()))
        base = round(rnd.uniform(1, 60), 1) if percent else round(rnd.uniform(800, 95000), 2)
        if (key, period) in self.damage.get("correct", ()):
            base = round(base + 111.5, 2)
        return base

    def state_of(self, key, period):
        for state in ("broken", "no_value", "struck_through", "formula_zero"):
            if (key, period) in self.damage.get(state, ()):
                return state
        return None

    def figure_cell(self, raw, state, spare, percent):
        """The cell of one figure, damaged the way `state` says."""
        style = self.o.get("number")
        if state == "broken":
            return Cell("#REF!")
        if state == "no_value":
            return Cell("n/a")
        if state == "formula_zero":
            return Cell(0, f=["", spare], fmt="#,##0.00")
        if percent:
            cell = Cell(round(raw / 100, 6), fmt="0.0%")
        elif style == "de_text":
            s = "{:,.2f}".format(abs(raw)).replace(",", "\0").replace(".", ",").replace("\0", ".")
            cell = Cell(("-" if raw < 0 else "") + s)
        elif style == "paren":
            cell = Cell(raw, fmt="#,##0;(#,##0)" if raw == int(raw) else "#,##0.00;(#,##0.00)")
        else:
            cell = Cell(raw, fmt=self.o.get("numfmt", "#,##0.00"))
        if state == "struck_through":
            cell.look["strike"] = True
        return cell


def head_cell(style, period, lang, fiscal):
    if style == "fy":
        # A file over several years: the fiscal year each month belongs to, named by the year it ends in.
        year = period.year - (period.month < fiscal.month)
        return Cell("FY%02d P%02d" % ((year + 1) % 100, (period.month - fiscal.month) % 12 + 1))
    if style in ("actplan", "plain"):
        return header("de_long" if lang == "de" else "en", period)
    return header(style, period, fiscal)


def columns(o, w, periods):
    """The columns of a table across, left to right: (kind, period or None, extra)."""
    cols, traps = [], o.get("traps", ())
    for i, p in enumerate(periods):
        cols.append(("period", p, None))
        if o.get("actplan"):
            cols.append(("plan", p, w["plan"]))
            cols.append(("var", p, w["var"]))
        if "quarter" in traps and p.month % 3 == 0:
            cols.append(("sum", p, ("%s %d" % (w["quarter"] % (p.month // 3), p.year), 3)))
        if "ytd" in traps and (p.month == 12 or i == len(periods) - 1):
            cols.append(("sum", p, ("%s %d" % (w["ytd"], p.year), p.month)))
        if "total" in traps and (p.month == 12 or i == len(periods) - 1):
            cols.append(("sum", p, ("%s %d" % (w["total"], p.year), p.month)))
    return cols


def statement(b, sheet, sections, periods, prefix="", subtotal=True, grand=True):
    """
    A table across: sections of line items with their sums, a column (or three) per month. `sections` is
    [(heading, [(key, label, {name, other, suggested, percent})])].
    """
    o, w, case = b.o, b.w, b.case
    top = o.get("top", 3) + b.move.get("rows", 0)
    left = o.get("left", 0) + b.move.get("cols", 0)
    labels = left + (1 if o.get("account", True) else 0)
    first = labels + 1
    style = o.get("style", "date")
    scale = o.get("scale", 1)
    cols = columns(o, w, periods)
    two_row, actplan = o.get("two_row"), o.get("actplan")

    sheet.set(0, 0, o.get("title", sheet.name))
    sheet.set(1, 0, w["kunit"] if scale == 1000 else w["unit"])
    head = top + (1 if two_row else 0)
    year_at, heads, spans = {}, {}, []
    for n, (kind, p, extra) in enumerate(cols):
        c = first + n
        if kind == "period":
            if actplan:
                h = sheet.set(top, c, head_cell(style, p, b.lang, o.get("fiscal")), fill="DDEBF7")
                sheet.merge(h, 1, 3)
                sheet.set(top + 1, c, w["actual"])
            else:
                h = sheet.set(head, c, header("month_only", p) if two_row else head_cell(style, p, b.lang, o.get("fiscal")))
            heads[c] = h
            year_at.setdefault(p.year, []).append(c)
        elif kind == "sum":
            sheet.set(head, c, extra[0], color="1F4E78")
        else:
            sheet.set(top + 1, c, extra)
    if two_row:
        for year, cs in year_at.items():
            h = sheet.set(top, cs[0], year)
            sheet.merge(h, 1, cs[-1] - cs[0] + 1)
    end = first + len(cols)
    # Blocks of the same months again, headed as plan or prior year, to the right of the months.
    blocks = []
    for name in o.get("blocks", ()):
        year = periods[-1].year
        title = sheet.set(top - 1, end + 1, "%s %d" % (w[name], year if name != "prior" else year - 1), fill="FCE4D6")
        sheet.merge(title, 1, 12)
        for m in range(1, 13):
            sheet.set(top, end + m, head_cell(style, D(year, m, 1), b.lang, o.get("fiscal")))
        blocks.append(end + 1)
        end += 14

    r = head + (2 if actplan else 1)
    flag_cell = None
    closed = b.done
    if o.get("flag"):
        # The newest month is not closed yet where `open_month` is set: it has ended and is still a forecast.
        if o.get("open_month") and b.version == 1:
            closed = last_completed(b.done.replace(day=1))
        for n, (kind, p, _) in enumerate(cols):
            if kind == "period":
                flag_cell = flag_cell or sheet.set(r, first + n, "")
                sheet.set(r, first + n, w["actual"] if p <= closed else w["fc"])
        flag_cell = sheet.get(r, first)
        sheet.set(r, labels, "Status")
        r += 1

    totals = []
    for heading, rows in sections:
        if heading in b.damage.get("remove_section", ()):
            for key, label, opts in rows:
                lost(b, key, label, opts, sheet, "not_found")
            continue
        sheet.set(r, labels, heading, color="1F4E78")
        r += 1
        section_rows = list(rows)
        if b.move.get("reorder_rows"):
            section_rows = section_rows[::-1]
        start = r
        for key, label, opts in section_rows:
            shown = b.damage.get("rename_label", {}).get(key, label)
            twice = key in b.damage.get("twice", ())
            percent = opts.get("percent", False)
            sign = opts.get("sign", o.get("sign", 1))
            if o.get("account", True):
                sheet.set(r, left, str(4000 + (r * 7) % 900) if o.get("account_text", True) else 4000 + (r * 7) % 900)
            label_cell = sheet.set(r, labels, shown)
            settings = dict(scale=1 if percent else scale, sign=sign, percent=percent)
            if flag_cell is not None:
                settings["actuals"] = {"kind": "flag_line", "cell": flag_cell, "words": [w["actual"]]}
            elif o.get("words_rule"):
                settings["actuals"] = {"kind": "header_words", "words": [w["actual"]]}
            if o.get("number") == "de_text" and not percent:
                settings["numberStyle"] = "de"
            if o.get("fiscal"):
                settings["fiscalYear"] = {"label": "FY%d" % (o["fiscal"].year + 1), "starts": o["fiscal"].isoformat()}
            gone = key in b.damage.get("rename_label", {}) or twice
            line = None
            if not gone or b.version == 1:
                line = case.line(prefix + key, opts.get("name", label), label_cell, opts.get("other", ()), opts.get("suggested"), **settings)
            else:
                line = lost(b, prefix + key, label, opts, sheet, "found_twice" if twice else "not_found", label_cell)
            spare = Cell(None)
            spare.sheet, spare.r, spare.c = sheet, r, end + 8
            actual_cells = {}
            for n, (kind, p, extra) in enumerate(cols):
                c = first + n
                if kind == "period":
                    base = b.figure(prefix + key, p, percent)
                    raw = -base if sign < 0 else base
                    if o.get("number") == "paren" and opts.get("negative"):
                        raw = -raw
                    state = b.state_of(prefix + key, p)
                    if state == "formula_zero" and percent:
                        state = None
                    cell = b.figure_cell(raw, state, spare, percent)
                    sheet.set(r, c, cell)
                    actual_cells[c] = (p, raw)
                    if line.held:
                        continue
                    value = round(raw * settings["scale"] * sign, 6)
                    role = "actual" if p <= (closed if o.get("flag") else b.done) else "forecast"
                    entry = Entry(p, cell, value, heads[c], role)
                    entry.state = state
                    line.entries.append(entry)
                elif kind == "plan":
                    sheet.set(r, c, round(b.figure(prefix + key + " plan", p, percent) / (100 if percent else 1), 4),
                              fmt="0.0%" if percent else "#,##0")
                elif kind == "var":
                    a, plan = sheet.get(r, c - 2), sheet.get(r, c - 1)
                    if isinstance(a.v, (int, float)) and a.f is None:
                        sheet.set(r, c, Cell(round(a.v - plan.v, 6), f=["", a, "-", plan], fmt="0.0%" if percent else "#,##0"))
                elif not percent:
                    span = [x for x in actual_cells if actual_cells[x][0] > D(p.year, 1, 1) - dt.timedelta(days=1)][-extra[1]:]
                    parts, total = ["0"], 0
                    for x in span:
                        cell = sheet.get(r, x)
                        if isinstance(cell.v, (int, float)) and not cell.look.get("strike"):
                            parts += ["+", cell]
                            total += cell.v
                    sheet.set(r, c, Cell(round(total, 6), f=parts, fmt="#,##0"))
            for k, at in enumerate(blocks):
                for m in range(1, 13):
                    sheet.set(r, at + m - 1, round(b.figure("%s %s" % (prefix + key, o["blocks"][k]), D(periods[-1].year, m, 1)), 2),
                              fmt="#,##0")
            if not line.held:
                sent = [e for e in line.entries if e.role == "actual" and not e.state]
                line.pick = sent[-1].cell if sent else label_cell
            if twice:
                # A second row of the same name, as after a copy and paste; half the time it is hidden.
                r += 1
                sheet.set(r, labels, shown)
                for c, (p, raw) in actual_cells.items():
                    sheet.set(r, c, round(raw / 2, 2), fmt="#,##0.00")
                if o.get("hide_copy"):
                    sheet.hidden_rows.add(r)
            r += 1
        if subtotal:
            totals.append(r)
            sheet.set(r, labels, "%s %s" % (w["total"], heading), color="1F4E78")
            sums(sheet, r, range(start, r), first, cols)
            r += 1
        r += o.get("gap", 1)
    if grand and totals:
        sheet.set(r, labels, o.get("grand", "Grand total"), color="C00000")
        sums(sheet, r, totals, first, cols)
        r += 2
    notes(b, sheet, r + 2, left)
    if o.get("hide"):
        sheet.hidden_rows |= {head + 3, head + 4}
        sheet.outline_rows |= {head + 5, head + 6}
        sheet.widths.update({first + 1: 0, first + 2: 3})
    if o.get("cond"):
        sheet.cond.append((sheet.get(head, first), Cell(None)))
        last = sheet.cond[-1][1]
        last.sheet, last.r, last.c = sheet, r, end - 1
    return r


def lost(b, key, label, opts, sheet, reason, label_cell=None):
    """A Place that version 2 has lost: its Metric is held as a whole."""
    cell = label_cell or Cell(label)
    if label_cell is None:
        cell.sheet, cell.r, cell.c = sheet, 0, 0
    line = b.case.line(key, opts.get("name", label), cell, opts.get("other", ()), opts.get("suggested"))
    line.held = reason
    line.pick = cell
    return line


def sums(sheet, r, rows, first, cols):
    """A row of sums over `rows`, as formulas with their results."""
    for n in range(len(cols)):
        c, parts, total = first + n, ["0"], 0
        for x in rows:
            cell = sheet.get(x, c)
            if cell is not None and isinstance(cell.v, (int, float)) and cell.fmt != "0.0%":
                parts += ["+", cell]
                total += cell.v
        if len(parts) > 1:
            sheet.set(r, c, Cell(round(total, 6), f=parts, fmt="#,##0"))


NOTES = {
    "en": ["Figures for the current month are preliminary.", "Travel includes the offsite (2,400).", "Rent: indexation from 2027?",
           "Ask finance about the accrual", "Open points", "v3 - do not overwrite"],
    "de": ["Werte des laufenden Monats sind vorläufig.", "Reisekosten inkl. Offsite (2.400).", "Miete: Indexierung ab 2027?",
           "Abgrenzung mit Buchhaltung klären", "Offene Punkte", "v3 - nicht überschreiben"],
}


def notes(b, sheet, r, left):
    """What people write below their tables: remarks, a small side calculation, numbers with no header."""
    sheet.set(r, left, b.w["notes"])
    for i, text in enumerate(NOTES[b.lang]):
        sheet.set(r + 1 + i, left, text)
    for i in range(6):
        sheet.set(r + 8 + i, left + 1, "%s %d" % (b.w["notes"], i + 1))
        for c in range(3):
            sheet.set(r + 8 + i, left + 2 + c, 100 * (i + 1) + c, fmt="#,##0")


def table_down(b, sheet, metrics, periods, title=None, top=0, left=0, quarters=False, total=False, flag=False):
    """A table down: a column per Metric, a row per month, with sums of quarters and years between the months."""
    o, w = b.o, b.w
    top += b.move.get("rows", 0)
    left += b.move.get("cols", 0)
    if title:
        t = sheet.set(top, left, title)
        sheet.merge(t, 1, len(metrics) + 1)
        top += 2
    sheet.set(top, left, w["month"])
    order = list(metrics)
    if b.move.get("reorder_cols"):
        order = order[::-1]
    lines = []
    style = o.get("down_style", "date")
    for j, (key, label, opts) in enumerate(order):
        c = left + 1 + j
        shown = b.damage.get("rename_label", {}).get(key, label)
        head = sheet.set(top, c, shown, fill="E2EFDA")
        percent = opts.get("percent", False)
        if key in b.damage.get("rename_label", {}):
            line = lost(b, key, label, opts, sheet, "not_found", head)
        else:
            settings = dict(percent=percent)
            line = b.case.line(key, opts.get("name", label), head, opts.get("other", ()), opts.get("suggested"), **settings)
        lines.append((key, line, c, percent))
    flag_col = left + 1 + len(order)
    closed = b.done
    if flag:
        sheet.set(top, flag_col, "Status")
    r = top + 1
    block = []
    for i, p in enumerate(periods):
        date = sheet.set(r, left, header(style, p))
        for key, line, c, percent in lines:
            raw = b.figure(key, p, percent)
            state = b.state_of(key, p)
            spare = Cell(None)
            spare.sheet, spare.r, spare.c = sheet, r, flag_col + 6
            cell = b.figure_cell(raw, state, spare, percent)
            sheet.set(r, c, cell)
            if line.held:
                continue
            entry = Entry(p, cell, raw, date, "actual" if p <= closed else "forecast")
            entry.state = state
            line.entries.append(entry)
        if flag:
            status = sheet.set(r, flag_col, w["actual"] if p <= closed else w["fc"])
            if i == 0:
                for _, line, _, _ in lines:
                    line.settings["actuals"] = {"kind": "flag_line", "cell": status, "words": [w["actual"]]}
        block.append(r)
        r += 1
        if (quarters and p.month % 3 == 0) or (total and (p.month == 12 or i == len(periods) - 1)):
            yearly = not (quarters and p.month % 3 == 0)
            name = "%s %d" % (w["total"], p.year) if yearly else "%s %d" % (w["quarter"] % (p.month // 3), p.year)
            sheet.set(r, left, name, color="1F4E78")
            span = block[-(p.month if yearly else 3):]
            for key, line, c, percent in lines:
                if percent:
                    continue
                parts, value = ["0"], 0
                for x in span:
                    cell = sheet.get(x, c)
                    if isinstance(cell.v, (int, float)):
                        parts += ["+", cell]
                        value += cell.v
                sheet.set(r, c, Cell(round(value, 6), f=parts, fmt="#,##0"))
            r += 1
    for key, line, c, percent in lines:
        sent = [e for e in line.entries if e.role == "actual" and not e.state]
        line.pick = sent[-1].cell if sent else line.label
    return r


def cover(b, sheet, metrics, date_on_each=True):
    """Single cells that are overwritten each month, dated by a cell below each."""
    w = b.w
    top = 2 + b.move.get("rows", 0)
    sheet.set(0, 0, b.o.get("title", w["cover"]))
    r = top
    for key, label, opts in metrics:
        label_cell = sheet.set(r, 1, b.damage.get("rename_label", {}).get(key, label))
        value = b.figure(key, b.done)
        cell = sheet.set(r, 2, value, fmt="#,##0.00")
        sheet.set(r + 1, 1, w["asof"])
        date = sheet.set(r + 1, 2, header("date", b.done))
        if key in b.damage.get("rename_label", {}):
            lost(b, key, label, opts, sheet, "not_found", label_cell)
        else:
            line = b.case.line(key, opts.get("name", label), label_cell, opts.get("other", ()), opts.get("suggested"),
                               dateRule={"kind": "cell", "cell": date})
            line.entries.append(Entry(b.done, cell, value, date))
            line.pick = cell
        r += 3


def journal(b, rows):
    """A long export of bookings: texts that name the lines, a date column beside them, thousands of amounts."""
    w, rnd = b.w, random.Random(b.o["id"] + "journal%d" % b.version)
    s = b.sheet(w["journal"])
    for c, name in enumerate([w["account"], w["text"], w["date"], w["amount"], "Cost centre"]):
        s.set(0, c, name)
    words = [x for _, items in SECTIONS[b.lang] for x in items]
    for i in range(1, rows + 1):
        s.set(i, 0, str(4000 + rnd.randrange(900)))
        s.set(i, 1, rnd.choice(words))
        s.set(i, 2, Cell(serial(D(2026, 1, 1)) + rnd.randrange(334), fmt="dd.mm.yyyy"))
        s.set(i, 3, round(rnd.uniform(-900, 9000), 2), fmt="#,##0.00")
        s.set(i, 4, "CC-%03d" % rnd.randrange(40))


def accounts(b, sheet, rows=300):
    """A chart of accounts: names like those of the lines, no figures to read."""
    rnd = random.Random(b.o["id"] + "accounts")
    words = [x for _, items in SECTIONS[b.lang] for x in items]
    sheet.set(0, 0, b.w["account"])
    sheet.set(0, 1, b.w["position"])
    for i in range(rows):
        sheet.set(i + 1, 0, 4000 + i)
        sheet.set(i + 1, 1, "%s %d" % (rnd.choice(words), i))


def months_range(first_year, last_year, upto=12):
    out = []
    for y in range(first_year, last_year + 1):
        out += months(y, 1, upto if y == last_year else 12)
    return out


def plan_of(b, count, sections=None, start=0, percent_in=None):
    """`count` sections as [(heading, [(key, label, opts)])]; a label used twice gets two Metrics."""
    chosen = (sections or SECTIONS[b.lang])[start:start + count]
    seen = {}
    for _, items in chosen:
        for label in items:
            seen[label] = seen.get(label, 0) + 1
    out = []
    for heading, items in chosen:
        rows = []
        for label in items:
            opts = {} if seen[label] == 1 else {"name": "%s (%s)" % (label, heading), "suggested": False}
            rows.append(("%s/%s" % (heading, label), label, opts))
        out.append((heading, rows))
    return out


def keys(plan):
    return [row[0] for _, rows in plan for row in rows]


def damage_for(b, plan, kinds, prefix=""):
    """What version 2 breaks, chosen from the keys of the table: the same choice on every run."""
    rnd = random.Random(b.o["id"] + prefix + "damage")
    pool = [prefix + k for k in keys(plan)]
    rnd.shuffle(pool)
    out = {}
    early = D(2026, 3, 1)
    for kind in kinds:
        if kind == "rename_label":
            k = pool.pop()[len(prefix):]
            out[kind] = {k: k.split("/")[-1] + " (new)"}
        elif kind == "twice":
            out[kind] = {pool.pop()[len(prefix):]}
        elif kind == "remove_section":
            heading = plan[-1][0]
            out[kind] = {heading}
            pool = [k for k in pool if not k.startswith(prefix + heading + "/")]
        else:
            out[kind] = {(pool.pop(), early if kind != "correct" else D(2026, 5, 1))}
    return out


def opex(b):
    """Operating costs by cost centre over several years, a tab per year or one long tab, with a journal."""
    o = b.o
    plan = plan_of(b, o.get("sections", 6))
    if b.version == 2:
        b.damage = {**damage_for(b, plan, o.get("breaks", ())), **o.get("damage", {})}
    tab = o.get("tab", "OPEX")
    s = b.sheet(tab)
    statement(b, s, plan, months_range(*o["years"]))
    accounts(b, b.sheet("Kontenplan" if b.lang == "de" else "Chart of accounts"), o.get("accounts", 300))
    journal(b, o.get("journal", 800))
    info = b.sheet("Info", hidden=True)
    notes(b, info, 0, 0)


def pnl(b):
    """A profit and loss statement in thousands, revenue above costs, and a summary that refers to it."""
    o, de = b.o, b.lang == "de"
    revenue = [("Umsatzerlöse" if de else "Revenue", ["Produkte", "Dienstleistungen", "Wartung", "Schulungen"] if de else
                ["Products", "Services", "Support", "Courses"]),
               ("Materialaufwand" if de else "Cost of sales", ["Waren", "Fremdleistungen", "Logistik"] if de else
                ["Goods", "Subcontractors", "Logistics"])]
    plan = plan_of(b, 2, revenue) + plan_of(b, o.get("sections", 4))
    if b.version == 2:
        b.damage = damage_for(b, plan, o.get("breaks", ()))
    s = b.sheet(o.get("tab", "GuV 2026" if de else "P&L 2026"))
    statement(b, s, plan, months_range(*o["years"]), grand=True)
    summary = b.sheet(b.w["summary"])
    summary.set(0, 0, b.w["summary"])
    r = 2
    for row in s.cells:
        if isinstance(row.v, str) and row.v.startswith(b.w["total"] + " ") and row.c <= 2:
            summary.set(r, 0, "Σ " + row.v)
            x = s.get(row.r, row.c + 1)
            if x is not None:
                summary.set(r, 1, Cell(x.v, f=["", x], fmt="#,##0"))
            r += 1
    journal(b, o.get("journal", 300))


def revenue_model(b):
    """A tab per region and product line, each with its own months across, and a driver tab down."""
    o, de = b.o, b.lang == "de"
    regions = ["DACH", "Benelux", "Nordics", "Iberia", "UK & Ireland", "France", "Italy", "Americas"][: o.get("tabs", 6)]
    items = ["Neukunden", "Bestandskunden", "Kündigungen", "Durchschnittspreis"] if de else ["New business", "Renewals", "Churn", "Average price"]
    periods = months_range(*o["years"])
    for n, region in enumerate(regions):
        rows = [("%s/%s" % (region, x), x, {"name": "%s %s" % (x, region), "suggested": False}) for x in items]
        plan = [("Abonnements" if de else "Subscriptions", rows)]
        if b.version == 2 and n == 1:
            b.damage = damage_for(b, plan, o.get("breaks", ()))
        statement(b, b.sheet(region), plan, periods, grand=False)
        if b.version == 2 and n == 1:
            b.damage = {}
    drivers = [("leads", "Leads" , {}), ("demos", "Demos", {}), ("winrate", "Abschlussquote" if de else "Win rate", {"percent": True}),
               ("seats", "Lizenzen verkauft" if de else "Seats sold", {})]
    table_down(b, b.sheet("Treiber" if de else "Drivers"), drivers, periods, title="Treiber" if de else "Drivers",
               quarters=True, total=True, flag=o.get("down_flag", False))
    summary = b.sheet(b.w["summary"])
    for i, region in enumerate(regions):
        first = b.case.sheets[i]
        summary.set(2 + i, 0, "Σ " + region)
        x = next(c for c in first.cells if c.f is not None)
        summary.set(2 + i, 1, Cell(x.v, f=["", x], fmt="#,##0"))


def cash_plan(b):
    """Cash by week or month down, long, with sums between, plus balances on a cover sheet."""
    o, de = b.o, b.lang == "de"
    periods = months_range(*o["years"])
    cover(b, b.sheet(b.w["cover"]), [("bank", "Bankbestand" if de else "Cash at bank", {}),
                                     ("credit", "Kreditlinie frei" if de else "Unused credit line", {}),
                                     ("overdue", "Überfällige Forderungen" if de else "Overdue receivables", {}),
                                     ("payables", "Offene Verbindlichkeiten" if de else "Open payables", {})])
    inflow = [("in1", "Kundenzahlungen" if de else "Customer receipts", {}), ("in2", "Fördermittel" if de else "Grants", {}),
              ("in3", "Zinserträge" if de else "Interest received", {}), ("in4", "Sonstige Einzahlungen" if de else "Other receipts", {})]
    outflow = [("out1", "Gehaltszahlungen" if de else "Payroll paid", {}), ("out2", "Lieferanten" if de else "Suppliers", {}),
               ("out3", "Steuern" if de else "Taxes", {}), ("out4", "Tilgung" if de else "Loan repayment", {}),
               ("out5", "Mietzahlungen" if de else "Rent paid", {})]
    if b.version == 2:
        b.damage = damage_for(b, [("", [(k, k, {}) for k in ("in2", "out3")])], ())
        b.damage = {"broken": {("in1", D(2026, 2, 1))}, "no_value": {("out2", D(2026, 4, 1))}, "correct": {("out1", D(2026, 6, 1))},
                    "rename_label": {"out4": "Darlehen Tilgung" if de else "Loan repayments"}}
    table_down(b, b.sheet("Einzahlungen" if de else "Receipts"), inflow, periods, title="Einzahlungen" if de else "Receipts",
               quarters=o.get("quarters", True), total=True)
    table_down(b, b.sheet("Auszahlungen" if de else "Payments"), outflow, periods, title="Auszahlungen" if de else "Payments",
               quarters=o.get("quarters", True), total=True, left=1, top=3, flag=o.get("down_flag", False))
    journal(b, o.get("journal", 2000))
    accounts(b, b.sheet("Lieferanten-Stamm" if de else "Vendor master"), 600)


def headcount(b):
    """People by department: a table down per tab with many departments, and an overview across."""
    o, de = b.o, b.lang == "de"
    periods = months_range(*o["years"])
    departments = (["Vertrieb", "Marketing", "Entwicklung", "Betrieb", "Finanzen", "Personal", "Recht", "Support", "Einkauf", "Qualität"] if de else
                   ["Sales", "Marketing", "Engineering", "Operations", "Finance", "People", "Legal", "Support", "Procurement", "Quality"])
    departments = departments[: o.get("departments", 8)]
    for n in range(0, len(departments), 4):
        cols = []
        for d in departments[n:n + 4]:
            cols.append(("fte/" + d, "FTE %s" % d, {}))
            cols.append(("open/" + d, ("Offene Stellen %s" if de else "Open roles %s") % d, {}))
        if b.version == 2:
            b.damage = {"broken": {("fte/" + departments[n], D(2026, 2, 1))}} if n == 0 else {}
            if n == 4:
                b.damage = {"rename_label": {"open/" + departments[4]: "Vacancies"}, "struck_through": {("fte/" + departments[5], D(2026, 3, 1))}}
        table_down(b, b.sheet("HC %d" % (n // 4 + 1)), cols, periods, total=False, quarters=o.get("quarters", False), top=1, left=n % 3)
    if b.version == 2:
        b.damage = {}
    rows = [("turnover/" + d, d, {"percent": True, "name": ("Fluktuation %s" if de else "Attrition %s") % d, "suggested": False}) for d in departments]
    statement(b, b.sheet("Fluktuation" if de else "Attrition"), [("Fluktuation" if de else "Attrition", rows)], periods, subtotal=False, grand=False)
    people = b.sheet("Personen" if de else "People list")
    rnd = random.Random(o["id"] + "people")
    for c, name in enumerate(["ID", "Name", "Team", "Start", "FTE"]):
        people.set(0, c, name)
    for i in range(1, o.get("people", 900)):
        people.set(i, 0, "P%05d" % i)
        people.set(i, 1, "Person %d" % i)
        people.set(i, 2, rnd.choice(departments))
        people.set(i, 3, Cell(serial(D(2015, 1, 1)) + rnd.randrange(4300), fmt="dd.mm.yyyy"))
        people.set(i, 4, rnd.choice([1, 1, 1, 0.8, 0.5]))


def kpi_long(b):
    """A board pack: many statements on many tabs, every tab laid out a little differently."""
    o = b.o
    periods = months_range(*o["years"])
    for n in range(o.get("tabs", 6)):
        plan = plan_of(b, 1, start=n % len(SECTIONS[b.lang]))
        rows = [("u%d/%s" % (n, label), label, {"name": "%s %d" % (label, n), "suggested": False}) for _, items in plan for _, label, _ in items]
        heading = "%s %d" % (plan[0][0], n + 1)
        mine = [(heading, rows)]
        if b.version == 2 and n == 2:
            b.damage = damage_for(b, mine, o.get("breaks", ()))
        saved = {k: o.get(k) for k in ("top", "left")}
        o["top"], o["left"] = 3 + n % 4, n % 3
        statement(b, b.sheet("BU %02d" % (n + 1), hidden=n == o.get("hidden_tab")), mine, periods, grand=False)
        o.update({k: v for k, v in saved.items() if v is not None})
        for k, v in saved.items():
            if v is None:
                o.pop(k, None)
        if b.version == 2 and n == 2:
            b.damage = {}
    accounts(b, b.sheet("Lookup"), 500)
    journal(b, o.get("journal", 1000))


def make(o, builder):
    def version(n):
        b = Book(o, n)
        builder(b)
        if n == 2 and o.get("move", {}).get("reorder_tabs"):
            b.case.sheets.reverse()
        return b.case

    first, second = version(1), version(2)
    second.modified = "%sT09:00:00Z" % V2.isoformat()
    return (o["id"], [dict(files=[first]), dict(files=[second], previous=0)], ["big"])


FY = D(2025, 4, 1)
SHIFT = dict(rows=3, cols=2)
ALL = ("broken", "no_value", "correct", "struck_through", "rename_label")

# Each row: id, builder, options. The file names are those of version 1 and of the next month.
SPECS = [
    ("big-01-opex-monthly", opex, dict(years=(2023, 2027), style="date", names=["OPEX_2026-11.xlsx", "v18act_OPEX.xlsx"], move=SHIFT, breaks=ALL, journal=3000)),
    ("big-02-opex-two-row", opex, dict(years=(2024, 2026), two_row=True, traps=("quarter", "total"), names=["Kosten November.xlsx", "2026-12 Kosten NEU.xlsx"], lang="de", move=dict(cols=2, reorder_rows=True), breaks=("twice", "broken", "correct"))),
    ("big-03-opex-actual-plan", opex, dict(years=(2025, 2026), actplan=True, words_rule=True, names=["Cost report Nov.xlsx", "Cost report Dec FINAL (2).xlsx"], move=SHIFT, breaks=("formula_zero", "rename_label", "correct"), hide=True)),
    ("big-04-opex-actual-plan-de", opex, dict(years=(2025, 2026), actplan=True, lang="de", names=["BWA Kosten 11-26.xlsx", "BWA Kosten 12-26 korrigiert.xlsx"], move=dict(rows=5), breaks=("broken", "no_value"))),
    ("big-05-opex-blocks", opex, dict(years=(2025, 2026), blocks=("budget", "prior"), traps=("ytd",), names=["OpEx tracker.xlsm", "OpEx tracker 2027-01.xlsm"], move=dict(rows=2, cols=1, reorder_tabs=True), breaks=("remove_section", "correct"), cond=True)),
    ("big-06-opex-flags", opex, dict(years=(2024, 2027), flag=True, open_month=True, names=["Forecast file Nov.xlsx", "Forecast file Dec.xlsx"], move=SHIFT, breaks=("broken", "twice"))),
    ("big-07-opex-text", opex, dict(years=(2025, 2026), number="de_text", lang="de", style="iso", names=["Export Kosten.xlsx", "Export Kosten (1).xlsx"], move=dict(cols=3), breaks=("no_value", "rename_label", "correct"), shared=True)),
    ("big-08-pnl-teur", pnl, dict(years=(2024, 2027), scale=1000, style="month_end", traps=("quarter", "ytd", "total"), names=["P&L Model Nov 26.xlsx", "P&L Model Dec 26.xlsx"], move=SHIFT, breaks=ALL)),
    ("big-09-guv-costs-negative", pnl, dict(years=(2025, 2026), lang="de", scale=1000, sign=-1, two_row=True, traps=("quarter",), names=["GuV_Nov.xlsx", "Ergebnisrechnung Dezember.xlsx"], move=dict(reorder_rows=True, rename_tab={"GuV 2026": "GuV 2026-12"}), breaks=("broken", "struck_through", "correct"))),
    ("big-10-pnl-paren", pnl, dict(years=(2025, 2027), sign=-1, number="paren", style="de", lang="de", names=["Monatsabschluss.xlsx", "Monatsabschluss Dez.xlsx"], move=dict(rows=4, reorder_tabs=True), breaks=("twice", "no_value"), hide_copy=True)),
    ("big-11-pnl-actual-plan-quarters", pnl, dict(years=(2025, 2026), actplan=True, words_rule=True, traps=("quarter", "total"), names=["Board P&L.xlsx", "Board P&L v2.xlsx"], move=SHIFT, breaks=("rename_label", "correct"), shared=True)),
    ("big-12-pnl-blocks", pnl, dict(years=(2026, 2026), blocks=("budget",), style="serial", traps=("total",), names=["Statement 2026.xlsx", "Statement 2026 (Dec close).xlsx"], move=dict(cols=2, rename_tab={"P&L 2026": "P&L FY26"}), breaks=("broken", "correct"))),
    ("big-13-pnl-serial", pnl, dict(years=(2022, 2026), style="serial", lang="de", traps=("ytd",), account=False, names=["GuV lang.xlsx", "GuV lang neu.xlsx"], move=dict(rows=1, cols=1), breaks=("remove_section", "formula_zero"), numfmt="General")),
    ("big-14-pnl-fiscal", pnl, dict(years=(2025, 2027), style="fy", fiscal=FY, names=["FY26 P08 results.xlsx", "FY26 P09 results.xlsx"], move=SHIFT, breaks=("broken", "rename_label", "correct"))),
    ("big-15-revenue-model", revenue_model, dict(years=(2023, 2027), names=["Revenue model.xlsx", "Revenue model v7.xlsx"], move=dict(rows=2, reorder_tabs=True), breaks=("broken", "correct"), tabs=8)),
    ("big-16-revenue-modell-de", revenue_model, dict(years=(2024, 2027), lang="de", two_row=True, traps=("quarter", "total"), names=["Umsatzmodell.xlsx", "Umsatzmodell_2027-01.xlsx"], move=SHIFT, breaks=("rename_label", "no_value"), down_flag=True)),
    ("big-17-revenue-flags", revenue_model, dict(years=(2025, 2027), flag=True, open_month=True, names=["Rolling forecast.xlsx", "Rolling forecast Jan.xlsx"], move=dict(cols=2), breaks=("twice", "correct"), tabs=5, hide=True)),
    ("big-18-revenue-actual-plan", revenue_model, dict(years=(2025, 2026), actplan=True, words_rule=True, lang="de", names=["Vertriebscontrolling.xlsx", "Vertriebscontrolling Dez.xlsx"], move=dict(rows=3), breaks=("broken", "struck_through"), tabs=4)),
    ("big-19-cash-plan", cash_plan, dict(years=(2023, 2027), names=["Cash plan.xlsx", "Cash plan week 2.xlsx"], move=SHIFT, journal=3000)),
    ("big-20-liquiditaet", cash_plan, dict(years=(2024, 2027), lang="de", down_style="de_long", names=["Liquiditätsplanung.xlsx", "Liqui Januar.xlsx"], move=dict(rows=4, reorder_cols=True), down_flag=True)),
    ("big-21-cash-month-end", cash_plan, dict(years=(2021, 2026), down_style="month_end", quarters=False, names=["Treasury.xlsx", "Treasury December.xlsx"], move=dict(cols=2, reorder_tabs=True), shared=True, journal=1500)),
    ("big-22-headcount", headcount, dict(years=(2022, 2027), names=["Headcount report.xlsx", "HC Dec.xlsx"], move=dict(rows=2, cols=1), departments=10, people=2500)),
    ("big-23-personal", headcount, dict(years=(2024, 2026), lang="de", down_style="de_long", quarters=True, names=["Personalbericht.xlsx", "Personalbericht Dezember.xlsx"], move=dict(reorder_cols=True, reorder_tabs=True))),
    ("big-24-headcount-iso", headcount, dict(years=(2025, 2027), down_style="iso", style="iso", names=["people_kpis.xlsx", "people_kpis_next.xlsx"], move=SHIFT, shared=True)),
    ("big-25-board-pack", kpi_long, dict(years=(2023, 2026), tabs=12, hidden_tab=4, names=["Board pack Q4.xlsx", "Board pack January.xlsx"], move=dict(rows=2, reorder_tabs=True), breaks=("broken", "correct", "rename_label"))),
    ("big-26-board-pack-de", kpi_long, dict(years=(2025, 2027), tabs=20, lang="de", two_row=True, traps=("total",), names=["Vorstandsvorlage.xlsx", "Vorstandsvorlage 01-27.xlsx"], move=SHIFT, breaks=("twice", "no_value"), journal=500)),
    ("big-27-units-variance", kpi_long, dict(years=(2025, 2026), tabs=8, actplan=True, words_rule=True, traps=("quarter", "ytd", "total"), names=["Unit variance.xlsx", "Unit variance Dec.xlsx"], move=dict(cols=1), breaks=("struck_through", "correct"), journal=600)),
    ("big-28-units-blocks", kpi_long, dict(years=(2026, 2026), tabs=10, blocks=("budget", "prior"), lang="de", scale=1000, names=["Sparten.xlsx", "Sparten Dezember.xlsx"], move=dict(rows=6), breaks=("broken", "rename_label"), journal=400)),
    ("big-29-units-mixed", kpi_long, dict(years=(2024, 2027), tabs=6, flag=True, lang="de", style="de", names=["Kostenstellen mixed.xlsx", "Kostenstellen mixed neu.xlsx"], move=dict(rows=1, reorder_rows=True), breaks=("formula_zero", "correct"), cond=True, hide=True)),
    ("big-30-opex-everything", opex, dict(years=(2022, 2027), two_row=True, traps=("quarter", "ytd", "total"), blocks=("budget", "prior"), scale=1000, lang="de", names=["Kosten Gesamt FINAL.xlsx", "Kosten Gesamt FINAL_v2 (überarbeitet).xlsx"], move=dict(rows=3, cols=2, reorder_rows=True, reorder_tabs=True), breaks=ALL, journal=2000, hide=True, cond=True)),
]

BIG = [(lambda i=i, f=f, o=o: make({**o, "id": i}, f)) for i, f, o in SPECS]
