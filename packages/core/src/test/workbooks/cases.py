# The fixed corpus of spec 0147: every row of its test tables A and B as a workbook (or two) made from a truth table.
# A case is a list of versions; a version is (files, options). See generate.py for the truth they are written with.
import copy
import datetime as dt

from layouts import D, Case, Entry, across, down, header, last_completed, months, serial, single
from writers import Cell

Y = months(2026, 1, 12)
H1 = months(2026, 1, 6)
CASES = []


def case(fn):
    CASES.append(fn)
    return fn


def one(c, **kw):
    """A case of one version."""
    return [dict(files=[c], **kw)]


def pnl(c, sheet=None, **kw):
    s = sheet or c.sheet("P&L")
    across(c, s, [("revenue", "Revenue"), ("orders", "Orders"), ("headcount", "Headcount")], Y, **kw)
    return s


# --- A1 layout ------------------------------------------------------------------------------------------------------------

@case
def a1_across():
    c = Case("a1-across", ["A1.across"])
    pnl(c)
    return c.id, one(c)


@case
def a1_down():
    c = Case("a1-down", ["A1.down"])
    down(c, c.sheet("Monthly"), [("revenue", "Revenue"), ("orders", "Orders")], Y)
    return c.id, one(c)


@case
def a1_transposed():
    c = Case("a1-transposed", ["A1.transposed"])
    s = c.sheet("Model")
    across(c, s, [("revenue", "Revenue"), ("orders", "Orders")], H1)
    down(c, s, [("cash", "Cash"), ("debt", "Debt")], H1, top=6)
    return c.id, one(c)


@case
def a1_several_tables():
    c = Case("a1-several-tables", ["A1.several_tables"])
    s = c.sheet("Board")
    across(c, s, [("revenue", "Revenue")], H1)
    across(c, s, [("headcount", "Headcount")], H1, top=5)
    across(c, s, [("orders", "Orders")], H1, top=10, left=2)
    return c.id, one(c)


@case
def a1_leading_empty():
    c = Case("a1-leading-empty", ["A1.leading_empty"])
    pnl(c, top=9, left=5)
    return c.id, one(c)


@case
def a1_two_row_header():
    c = Case("a1-two-row-header", ["A1.two_row_header"], today=D(2027, 3, 10))
    across(c, c.sheet("P&L"), [("revenue", "Revenue"), ("orders", "Orders")], months(2026, 7, 12) + months(2027, 1, 4), two_row=True)
    return c.id, one(c)


@case
def a1_merged_labels():
    c = Case("a1-merged-labels", ["A1.merged_labels"])
    s = c.sheet("P&L")
    across(c, s, [("revenue", "Revenue"), ("spacer", "Revenue (net)", {"suggested": False}), ("orders", "Orders")], H1)
    label = s.get(c.lines["revenue"].label.r, 0)
    s.merge(label, 2, 1)
    for cell in [x for x in s.cells if x.r == label.r + 1]:
        s.cells.remove(cell)
    del c.lines["spacer"], c.metrics["spacer"]
    return c.id, one(c)


# --- A2 scope -------------------------------------------------------------------------------------------------------------

@case
def a2_one_row():
    c = Case("a2-one-row", ["A2.one_row"])
    across(c, c.sheet("Sheet1"), [("revenue", "Revenue")], Y)
    return c.id, one(c)


@case
def a2_one_column():
    c = Case("a2-one-column", ["A2.one_column"])
    down(c, c.sheet("Sheet1"), [("revenue", "Revenue")], Y)
    return c.id, one(c)


@case
def a2_one_cell():
    c = Case("a2-one-cell", ["A2.one_cell"])
    single(c, c.sheet("Sheet1"), "cash", "Cash", 0, 0, 48210.5, date=D(2026, 11, 1))
    return c.id, one(c)


def many(c, tabs, metrics, hidden=()):
    per = max(1, metrics // tabs)
    n = 0
    for t in range(tabs):
        s = c.sheet("Unit %02d" % (t + 1), hidden=t in hidden)
        rows = []
        for _ in range(per):
            if n < metrics:
                rows.append(("m%d" % n, "Metric %02d" % n))
                n += 1
        if rows:
            across(c, s, rows, months(2026, 9, 12))
        else:
            s.set(0, 0, "Notes")
    while n < metrics:
        across(c, c.sheets[-1], [("m%d" % n, "Metric %02d" % n)], months(2026, 9, 12), top=10 + 3 * n)
        n += 1


@case
def a2_thirty_metrics():
    c = Case("a2-thirty-metrics", ["A2.thirty_metrics_12_tabs"])
    many(c, 12, 30)
    return c.id, one(c)


@case
def a2_hidden_tab():
    c = Case("a2-hidden-tab", ["A2.hidden_tab"])
    many(c, 3, 3, hidden=(1, 2))
    return c.id, one(c)


@case
def a2_many_tabs():
    c = Case("a2-many-tabs", ["A2.twenty_plus_tabs"])
    many(c, 23, 6)
    return c.id, one(c)


# --- A3 labels ------------------------------------------------------------------------------------------------------------

@case
def a3_sections():
    c = Case("a3-sections", ["A3.same_label_sections"])
    across(c, c.sheet("P&L"), [("section", "Germany"), ("de", "Revenue", {"name": "Revenue Germany"}),
                               ("section", "Austria"), ("at", "Revenue", {"name": "Revenue Austria"})], H1)
    return c.id, one(c)


@case
<<<<<<< HEAD
def a3_block_titles():
    # The same lines in three blocks under one header; only a title left of the labels tells the blocks apart.
    def make():
        c = Case("a3-block-titles", ["A3.same_label_sections"])
        rows = []
        for key, title in (("north", "Harbour depot"), ("south", "Valley depot"), ("west", "Ridge depot")):
            rows.append(("title", title, "checked") if key == "south" else ("title", title))
            rows += [(key + "_fuel", "Fuel", {"name": "Fuel " + title}), (key + "_tyres", "Tyres", {"name": "Tyres " + title})]
        across(c, c.sheet("Fleet"), rows, H1, left=1)
        return c

    a, b = make(), make()
    # One title is deleted: its lines fall under the title above, and neither block can be told any more.
    gone = next(x for x in b.sheets[0].cells if x.v == "Valley depot")
    b.sheets[0].cells.remove(gone)
    for part in ("fuel", "tyres"):
        hold(b, "north_" + part, "found_twice")
        hold(b, "south_" + part, "not_found")
    return a.id, [dict(files=[a]), dict(files=[b], previous=0)]


@case
def a3_parent_row():
    # One title over two groups with the same lines; the second group is led by a line with figures of its own.
    c = Case("a3-parent-row", ["A3.same_label_sections"])
    across(c, c.sheet("Plan"), [("title", "Workshop"), ("first_parts", "Parts", {"name": "Parts, repairs"}),
                                ("first_hours", "Hours", {"name": "Hours, repairs"}), ("blank",), ("parent", "Service share"),
                                ("second_parts", "Parts", {"name": "Parts, service"}),
                                ("second_hours", "Hours", {"name": "Hours, service"})], H1, left=1)
    return c.id, one(c)


@case
=======
>>>>>>> origin/main
def a3_near_identical():
    c = Case("a3-near-identical", ["A3.near_identical"])
    across(c, c.sheet("P&L"), [("interco", "Intercompany sales"), ("sales", "Sales"), ("returns", "Sales returns")], H1)
    return c.id, one(c)


@case
def a3_spaces_breaks_footnotes():
    c = Case("a3-marks", ["A3.spaces_breaks_footnotes"])
    across(c, c.sheet("P&L"), [("revenue", "Revenue   ", {"name": "Revenue", "suggested": True}),
                               ("cost", "Cost of\nsales", {"name": "Cost of sales", "suggested": True}),
                               ("orders", "Orders¹", {"name": "Orders", "suggested": True}),
                               ("staff", "Headcount *)", {"name": "Headcount", "suggested": True})], H1)
    return c.id, one(c)


# --- A4 dates -------------------------------------------------------------------------------------------------------------

def dated(trait, style, periods=Y, today=D(2026, 12, 15), title=None, **kw):
    c = Case("a4-" + trait, ["A4." + trait], today=today)
    s = c.sheet("Plan")
    top = 2 if title else 0
    across(c, s, [("revenue", "Revenue"), ("orders", "Orders")], periods, style=style, top=top, **kw)
    if title:
        year = s.set(0, 0, title[0])
        for line in c.lines.values():
            line.settings[title[1]] = year
    return c, s


for _trait, _style in [("real_dates", "date"), ("serial_numbers", "serial"), ("month_end", "month_end"), ("de_short", "de"), ("de_long", "de_long"),
                       ("fr", "fr"), ("es", "es"), ("it", "it")]:
    def _make(trait=_trait, style=_style):
        c, _ = dated(trait, style)
        return c.id, one(c)
    case(_make)


@case
def a4_week():
    weeks = [D(2026, 10, 5) + dt.timedelta(weeks=i) for i in range(10)]
    c, _ = dated("week", "kw", weeks, title=("2026", "yearCell"), periodLength="week")
    return c.id, one(c)


@case
def a4_quarter():
    c, _ = dated("quarter", "quarter", [D(2026, m, 1) for m in (1, 4, 7, 10)], periodLength="quarter")
    return c.id, one(c)


@case
def a4_fiscal():
    periods = [D(2026, m, 1) for m in range(4, 13)]
    c, _ = dated("fiscal_period", "fy", periods, fiscal_start=D(2026, 4, 1),
                 fiscalYear={"label": "FY27", "starts": "2026-04-01"})
    c.traits.append("EC.year_asked_at_mapping")
    return c.id, one(c)


@case
def a4_month_numbers():
    c, _ = dated("month_numbers", "mn", title=("2026", "yearCell"))
    return c.id, one(c)


@case
def a4_week_year_asked():
    weeks = [D(2026, 10, 5) + dt.timedelta(weeks=i) for i in range(10)]
    c, _ = dated("week_year_asked", "kw", weeks, periodLength="week", year=2026)
    c.traits = ["EC.year_asked_at_mapping"]
    return c.id, one(c)


@case
def a4_year_not_said():
    a = Case("a4-year_not_said", ["EC.year_asked_at_mapping", "EC.year_rolls_over_unsaid"], today=D(2026, 11, 15))
    across(a, a.sheet("Plan"), [("revenue", "Revenue"), ("orders", "Orders")], months(2026, 1, 10), style="mn", year=2026)
    b = Case("a4-year_not_said", today=D(2027, 4, 10), name="a4-year_not_said v2.xlsx")
    across(b, b.sheet("Plan"), [("revenue", "Revenue"), ("orders", "Orders")], months(2027, 1, 3), style="mn", year=2026)
    for line in b.lines.values():
        line.held = "period_ambiguous"  # M1 to M3 again: nothing in the file says that they are of the next year.
        for e in line.entries:
            e.cell.v = e.value = e.value + 7
    return a.id, [dict(files=[a]), dict(files=[b], previous=0)]


@case
def a4_mixed():
    c, s = dated("mixed", "date")
    heads = sorted({e.date for line in c.lines.values() for e in line.entries}, key=lambda x: x.c)
    for i, cell in enumerate(heads):
        other = header(["date", "de", "iso", "de_long", "month_end", "en"][i % 6], Y[i])
        cell.v, cell.fmt = other.v, other.fmt
    return c.id, one(c)


# --- A5 traps -------------------------------------------------------------------------------------------------------------

@case
def a5_actual_and_plan():
    c = Case("a5-actual-plan", ["A5.actual_and_plan"])
    s = c.sheet("P&L")
    across(c, s, [("revenue", "Revenue"), ("orders", "Orders")], H1, top=1, traps=[(None, p) for p in H1],
           actuals={"kind": "header_words", "words": ["Actual"]})
    # Two header rows: the month over each pair, "Actual" and "Plan" below it.
    over = {}
    for line in c.lines.values():
        for e in line.entries:
            if e.date.c not in over:
                over[e.date.c] = s.set(0, e.date.c, e.date.v, fmt=e.date.fmt)
                s.merge(over[e.date.c], 1, 2)
                e.date.v, e.date.fmt = "Actual", "General"
                s.set(1, e.date.c + 1, "Plan")
            e.date = over[e.date.c]
    return c.id, one(c)


@case
def a5_forecast_filled():
    c = Case("a5-forecast-filled", ["A5.forecast_filled"], today=D(2026, 7, 10))
    s = pnl(c, top=1)
    flags = []
    for e in c.lines["revenue"].entries:
        flags.append(s.set(0, e.cell.c, "Act" if e.role == "actual" else "FC"))
    for line in c.lines.values():
        line.settings["actuals"] = {"kind": "flag_line", "cell": flags[0], "words": ["Act"]}
    return c.id, one(c)


@case
def a5_between_columns():
    c = Case("a5-between", ["A5.ytd_total_quarter_variance"])
    pnl(c, traps=[("Q1", Y[2]), ("YTD", Y[2]), ("Var %", Y[5]), ("Total H1", Y[5]), ("Q2 2026", Y[5]), ("Δ Plan", Y[8]), ("FY 2026", Y[11]), ("Gesamt", Y[11])])
    return c.id, one(c)


@case
def a5_prior_year():
    c = Case("a5-prior-year", ["A5.prior_year_block"])
    s = c.sheet("P&L")
    across(c, s, [("revenue", "Revenue"), ("orders", "Orders")], H1, top=1)
    c1 = max(x.c for x in s.cells) + 2
    s.set(0, c1, "Prior year")
    s.merge(s.get(0, c1), 1, len(H1))
    for i, p in enumerate(H1):
        s.set(1, c1 + i, header("de", p.replace(year=2025)))
        for line in c.lines.values():
            s.set(line.label.r, c1 + i, 111.0 + i)
    return c.id, one(c)


# --- A6 numbers -----------------------------------------------------------------------------------------------------------

def numbers(trait, kinds, **kw):
    c = Case("a6-" + trait, ["A6." + trait])
<<<<<<< HEAD
    across(c, c.sheet("P&L"), [("m%d" % i, "Line %s" % k + (" %d" % (i + 1) if kinds.count(k) > 1 else ""), {"number": k, **kw}) for i, k in enumerate(kinds)], H1)
=======
    across(c, c.sheet("P&L"), [("m%d" % i, "Line %s" % k, {"number": k, **kw}) for i, k in enumerate(kinds)], H1)
>>>>>>> origin/main
    return c


for _trait, _kinds in [("decimal_comma", ["de_text"]), ("thousands_dot", ["de_text", "eur_text"]), ("thousands_comma", ["en_text"]),
                       ("thousands_space", ["space_text"]), ("thousands_nbsp", ["nbsp_text"]), ("thousands_apostrophe", ["apos_text"]),
                       ("currency", ["eur_text", "usd_text", "chf_text"]), ("percent", ["percent"]),
                       ("negatives_parentheses", ["paren_text", "paren_format"]), ("negatives_trailing", ["trailing_minus"]), ("text_numbers", ["text_plain"])]:
    def _make(trait=_trait, kinds=_kinds):
        c = numbers(trait, kinds)
        return c.id, one(c)
    case(_make)


def scaled(trait, caption, scale):
    c = Case("a6-" + trait, ["A6." + trait])
    s = c.sheet("P&L")
    s.set(0, 0, caption)
    across(c, s, [("revenue", "Revenue"), ("opex", "OPEX")], H1, top=1, scale=scale)
    return c.id, one(c)


@case
def a6_thousands():
    return scaled("in_thousands", "in TEUR", 1000)


@case
def a6_millions():
    return scaled("in_millions", "Mio. EUR", 1000000)


@case
def a6_cost_sign():
    c = Case("a6-cost-sign", ["A6.costs_negative"])
    across(c, c.sheet("P&L"), [("opex", "OPEX")], H1, sign=-1)
    return c.id, one(c)


@case
def a6_no_number():
    c = numbers("dash_na_empty", ["typed", "typed", "typed", "typed"])
    for line, what in zip(c.lines.values(), ["-", "n/a", None, "tbd"]):
        e = [x for x in line.entries][3]
        e.cell.v, e.cell.fmt, e.state = what, "General", "not_a_number" if what == "tbd" else "no_value"
        line.pick = line.entries[-1].cell
    c.traits.append("EC.no_value_listed")
    return c.id, one(c)


# --- A7 broken ------------------------------------------------------------------------------------------------------------

def broken(trait, damage, external=False):
    c = Case("a7-" + trait, ["A7." + trait, "EC.broken_holds_the_period_only"])
    if external:
        c.traits.append("EC.external_link")
    c.external = external
    pnl(c)
    newest = [e for e in c.lines["orders"].entries if e.role == "actual"][-1]
    damage(c, newest)
    c.lines["orders"].pick = c.lines["orders"].entries[2].cell
    return c.id, one(c)


def _error(code):
    def damage(c, e):
        e.cell.v, e.cell.f, e.state = code, ["1/0" if code == "#DIV/0!" else "NA()" if code == "#N/A" else "#REF!+1"], "broken"
    return damage


for _trait, _code in [("ref", "#REF!"), ("div0", "#DIV/0!"), ("na", "#N/A")]:
    def _make(trait=_trait, code=_code):
        return broken(trait, _error(code))
    case(_make)


@case
def a7_no_saved_result():
    def damage(c, e):
        e.cell.f, e.cell.saved, e.state = ["%r*1" % e.value], False, "formula_without_result"
    return broken("no_saved_result", damage)


@case
def a7_external_link():
    def damage(c, e):
        e.cell.f, e.cell.saved, e.state = ["[1]Data!B2"], False, "formula_without_result"
        saved = c.lines["revenue"].entries[0].cell
        saved.f = ["[1]Data!B3"]  # A link with a saved result is read as that value.
    return broken("external_link", damage, external=True)


# --- A11 content ----------------------------------------------------------------------------------------------------------

def formula(cell, *parts):
    cell.f = list(parts) or ["%r+0" % cell.v]
    return cell


@case
def a11_mixed():
    c = Case("a11-mixed", ["A11.mixed_typed_and_formula"])
    pnl(c)
    for i, line in enumerate(c.lines.values()):
        for j, e in enumerate(line.entries):
            if i == 0 or (j % 2 == 0 and i == 1) or j in (3, 4):
                formula(e.cell)
    return c.id, one(c)


@case
def a11_cross_tab():
    c = Case("a11-cross-tab", ["A11.formula_across_tabs"])
    s = pnl(c)
    data = c.sheet("Data 2026")
    for line in c.lines.values():
        for e in line.entries:
            src = data.set(e.cell.r, e.cell.c, e.cell.v)
            e.cell.f = [src]
    assert s
    return c.id, one(c)


@case
def a11_shared_and_array():
    c = Case("a11-shared-array", ["A11.shared_and_array"])
    s = pnl(c)
    data = c.sheet("Data")
    rev = c.lines["revenue"].entries
    for e in rev:
        e.cell.f = [data.set(e.cell.r, e.cell.c, e.cell.v)]
        e.cell.shared = (rev[0].cell, rev[-1].cell, 0)
    for e in c.lines["orders"].entries:
        e.cell.f, e.cell.array = ["SUM(%r)" % e.value], True
    assert s
    return c.id, one(c)


@case
def a11_replaced():
    a = Case("a11-replaced", ["A11.formula_replaced_and_back"])
    pnl(a)
    b = copy.deepcopy(a)
    b.name = "a11-replaced v2.xlsx"
    for e in b.lines["revenue"].entries:
        formula(e.cell)
    back = copy.deepcopy(a)
    back.name = "a11-replaced v3.xlsx"
    return a.id, [dict(files=[a]), dict(files=[b], previous=0), dict(files=[back], previous=1)]


@case
def a11_zero_formula():
    c = Case("a11-zero-formula", ["A11.formula_zero_empty_source", "EC.zero_formula"])
    pnl(c)
    data = c.sheet("Data")
    empty = [data.set(0, 0, None), data.set(0, 1, None)]
    same = [data.set(1, 0, 5), data.set(1, 1, 5)]
    nil = data.set(2, 0, 0)

    def zero(key, at, *parts):
        e = [x for x in c.lines[key].entries if x.role == "actual"][at]
        e.cell.v, e.cell.f, e.value = 0, list(parts), 0
        return e

    # Held: every cell the formula points to is empty. Sent: every other 0, however it comes about.
    held = zero("orders", -1, "SUM(", empty[0], ",", empty[1], ")")
    held.state = "formula_zero"
    zero("headcount", -1, same[0], "-", same[1])  # Points to filled cells.
    zero("revenue", -1, "1-1")  # Points to no cell.
    zero("revenue", -2, empty[0], "+", nil)  # One cell is empty, the other holds a typed 0.
    c.lines["orders"].pick = c.lines["orders"].entries[2].cell
    again = copy.deepcopy(c)
    [e for e in again.lines["orders"].entries if e.role == "actual"][-1].state = None
    return c.id, [dict(files=[c]), dict(files=[again], previous=0, confirmed=[("orders", held.period)])]


@case
def a11_typed_zero():
    c = Case("a11-typed-zero", ["A11.typed_zero"])
    pnl(c)
    newest = [e for e in c.lines["orders"].entries if e.role == "actual"][-1]
    newest.cell.v, newest.value = 0, 0
    return c.id, one(c)


@case
def a11_text_formula():
    c = Case("a11-text-formula", ["A11.formula_text_or_empty_string"])
    pnl(c)
    for key, text in [("orders", "pending"), ("headcount", "")]:
        line = c.lines[key]
        newest = [e for e in line.entries if e.role == "actual"][-1]
        newest.cell.v, newest.cell.f, newest.state = text, ['"%s"' % text], "not_a_number" if text else "no_value"
        line.pick = line.entries[2].cell
    return c.id, one(c)


# --- A8 looks -------------------------------------------------------------------------------------------------------------

def looks(trait, apply):
    c = Case("a8-" + trait, ["A8." + trait])
    s = pnl(c, top=1)
    apply(c, s)
    return c.id, one(c)


def _colour(c, s):
    for x in s.cells:
        if x.r == 3 or x.c % 3 == 0:
            x.look = {"fill": "FFF2CC", "color": "C00000"}


def _conditional(c, s):
    for line in c.lines.values():
        s.cond.append((line.entries[0].cell, line.entries[-1].cell))


def _hidden(c, s):
    s.hidden_rows.add(c.lines["orders"].label.r)
    s.outline_rows.update({c.lines["orders"].label.r, c.lines["headcount"].label.r})
    s.widths.update({3: 0, 4: 0})


def _narrow(c, s):
    s.widths.update({i: 2 for i in range(1, 13)})


for _trait, _apply in [("colours", _colour), ("conditional_formats", _conditional), ("hidden_and_grouped", _hidden), ("narrow_columns", _narrow)]:
    def _make(trait=_trait, apply=_apply):
        return looks(trait, apply)
    case(_make)


@case
def a8_strikethrough():
    c = Case("a8-strikethrough", ["A8.strikethrough", "EC.struck_through"])
    pnl(c, top=1)
    newest = [e for e in c.lines["orders"].entries if e.role == "actual"][-1]
    newest.cell.look, newest.state = {"strike": True}, "struck_through"
    again = copy.deepcopy(c)
    [e for e in again.lines["orders"].entries if e.role == "actual"][-1].state = None
    return c.id, [dict(files=[c]), dict(files=[again], previous=0, confirmed=[("orders", newest.period)])]


# --- edge cases ------------------------------------------------------------------------------------------------------------

@case
def ec_hidden_label_twice():
    def build(name):
        c = Case("ec-hidden_label_twice", ["EC.hidden_label_twice"], name=name)
        across(c, c.sheet("P&L"), [("revenue", "Revenue"), ("orders", "Orders")], H1)
        down(c, c.sheet("Monthly"), [("cash", "Cash")], H1)
        return c
    a, b = build("ec-hidden_label_twice.xlsx"), build("ec-hidden_label_twice v2.xlsx")
    rows, cols = b.sheets
    r = b.lines["revenue"].label.r + 1
    rows.insert("r", r, 1)
    for x in [x for x in rows.cells if x.r == r - 1]:
        rows.set(r, x.c, x.v if x.c == 0 else x.v + 1, fmt=x.fmt)
    rows.hidden_rows.add(r)
    at = b.lines["cash"].label.c + 1
    cols.insert("c", at, 1)
    for x in [x for x in cols.cells if x.c == at - 1]:
        cols.set(x.r, at, x.v if x.r == 0 else x.v + 1, fmt=x.fmt)
    cols.widths[at] = 0
    hold(b, "revenue", "found_twice")
    hold(b, "cash", "found_twice")
    return a.id, [dict(files=[a]), dict(files=[b], previous=0)]


# --- A9 languages ---------------------------------------------------------------------------------------------------------

LABELS = {"de": ("Umsatz", "Mitarbeiter"), "en": ("Revenue", "Employees"), "fr": ("Chiffre d'affaires", "Effectif"), "es": ("Ingresos", "Empleados"),
          "it": ("Ricavi", "Dipendenti"), "nl": ("Omzet", "Medewerkers"), "pl": ("Przychody", "Pracownicy")}


for _lang in LABELS:
    def _make(lang=_lang):
        c = Case("a9-" + lang, ["A9." + lang])
        rev, staff = LABELS[lang]
        across(c, c.sheet("P&L"), [("revenue", rev, {"name": "Revenue", "other": (), "suggested": lang == "en"}),
                                   ("staff", staff, {"name": "Employees", "suggested": lang == "en"})], Y, style=lang)
        return c.id, one(c)
    case(_make)


@case
def a9_mixed():
    c = Case("a9-mixed", ["A9.mixed"])
    across(c, c.sheet("Überblick"), [("revenue", "Umsatz", {"name": "Umsatz"}), ("staff", "Effectif"), ("orders", "Zamówienia")], H1, style="it")
    across(c, c.sheet("Ventas"), [("cash", "Liquidità")], H1, style="pl")
    return c.id, one(c)


# --- A10 formats ----------------------------------------------------------------------------------------------------------

def formatted(trait, fmt, name=None, label="Umsätze"):
    c = Case("a10-" + trait, ["A10." + trait], fmt=fmt, name=name)
    s = c.sheet("Tabelle1")
    text = fmt.startswith("csv")
    across(c, s, [("revenue", label), ("orders", "Aufträge")], H1, style="iso" if text else "date",
           number="de_text" if text else "typed")
    return c.id, one(c)


for _trait, _fmt, _name in [("xlsx", "xlsx", None), ("xlsm", "xlsm", None), ("xls", "xls", None), ("ods", "ods", None),
                            ("csv_semicolon", "csv", None), ("csv_windows_1252", "csv-1252", None), ("csv_utf8_bom", "csv-bom", None),
                            ("google_sheets_export", "gsheet", "Kennzahlen - Tabelle1.xlsx")]:
    def _make(trait=_trait, fmt=_fmt, name=_name):
        return formatted(trait, fmt, name)
    case(_make)


# --- B the next version ---------------------------------------------------------------------------------------------------

def opex(name, upto=10, today=None, year=2026):
    """The monthly OPEX file as it stands after month `upto`: actuals to there, a forecast after."""
    c = Case("opex", today=today or D(year, upto, 1) + dt.timedelta(days=40), name=name + ".xlsx")
    notes = c.sheet("Notes")
    notes.set(0, 0, "Monthly OPEX")
    s = c.sheet("OPEX 2026")
    across(c, s, [("section", "Sales & Marketing"), ("ads", "Ad spend"), ("events", "Events"),
                  ("section", "Operations"), ("rent", "Rent"), ("software", "Software")], Y)
    other = c.sheet("People")
    across(c, other, [("headcount", "Headcount")], Y)
    for line in c.lines.values():
        for e in line.entries:
            if e.role == "forecast":
                e.cell.v = round(e.cell.v + 0.25, 2)  # A forecast is not the figure that becomes actual.
                e.value = e.cell.v
    return c


def v2_of(name="2026-11 Kosten NEU"):
    return opex(name, upto=11)


def moved_row(sheet, label):
    return next(x for x in sheet.cells if x.v == label)


def nxt(trait, build, files=None, **kw):
    """Version 1 is mapped; version 2 is built from a fresh next month and changed by `build`."""
    a = opex("v18act_OPEX")
    b = v2_of()
    b.name = "OPEX final (2).xlsx" if trait.startswith("row") else b.name
    build(b)
    return "b-" + trait, [dict(files=[a]), dict(files=[b], previous=0, **kw)], ["B." + trait]


def _plain(b):
    pass


@case
def b_new_name():
    return nxt("new_file_name", _plain)


@case
def b_new_column():
    def build(b):
        s = b.sheets[1]
        s.insert("c", 1, 1)
        s.set(0, 1, "Cost centre")
        for line in b.lines.values():
            if line.label.sheet is s:
                s.set(line.label.r, 1, "CC-100")
    return nxt("new_column", build)


@case
def b_new_row():
    def build(b):
        s = b.sheets[1]
        r = moved_row(s, "Rent").r
        s.insert("r", r, 1)
        s.set(r, 0, "Cleaning")
        for c in range(1, 13):
            s.set(r, c, 55.0 + c)
    return nxt("new_row", build)


@case
def b_inserted():
    def build(b):
        for s in b.sheets[1:]:
            s.insert("r", 0, 4)
            s.insert("c", 0, 3)
    return nxt("inserted_above_left", build)


def swap_rows(sheet, a, b):
    for x in sheet.cells:
        x.r = b if x.r == a else a if x.r == b else x.r


@case
def b_reordered():
    def build(b):
        s = b.sheets[1]
        swap_rows(s, moved_row(s, "Ad spend").r, moved_row(s, "Events").r)
        swap_rows(s, moved_row(s, "Rent").r, moved_row(s, "Software").r)
    return nxt("rows_reordered", build)


@case
def b_tabs():
    def build(b):
        b.sheets[1].name = "OPEX 2026 (Nov)"
        b.sheets.reverse()
    return nxt("tab_renamed_reordered", build)


def hold(b, key, reason):
    b.lines[key].held = reason


@case
def b_label_renamed():
    def build(b):
        moved_row(b.sheets[1], "Events").v = "Trade fairs"
        hold(b, "events", "not_found")
    return nxt("label_renamed", build)


@case
def b_label_twice():
    def build(b):
        s = b.sheets[1]
        r = moved_row(s, "Events").r
        s.insert("r", r + 1, 1)
        for x in [x for x in s.cells if x.r == r]:
            s.set(r + 1, x.c, x.v if x.c == 0 else x.v + 1, fmt=x.fmt)
        hold(b, "events", "found_twice")
    return nxt("label_twice", build)


@case
def b_section_removed():
    def build(b):
        s = b.sheets[1]
        first = moved_row(s, "Operations").r
        s.cells = [x for x in s.cells if x.r < first]
        hold(b, "rent", "not_found")
        hold(b, "software", "not_found")
    return nxt("section_removed", build)


@case
def b_forecast_actual():
    return nxt("forecast_became_actual", _plain)


@case
def b_correction():
    def build(b):
        e = b.lines["rent"].entries[7]
        e.cell.v = e.value = round(e.value + 100, 2)
    return nxt("earlier_month_corrected", build)


@case
def b_year_rolls():
    a = opex("v18act_OPEX", upto=12, today=D(2027, 1, 10))
    b = opex("OPEX 2027-01", upto=12, today=D(2027, 2, 10))
    jan = D(2027, 1, 1)
    for s in b.sheets[1:]:
        head = s.set(0, 13, header("date", jan))
        for line in b.lines.values():
            if line.label.sheet is s:
                cell = s.set(line.label.r, 13, round(line.entries[-1].value + 9, 2), fmt="#,##0.00")
                line.entries.append(Entry(jan, cell, cell.v, head))
    return "b-year_rolls_over", [dict(files=[a]), dict(files=[b], previous=0)], ["B.year_rolls_over"]


@case
def b_single():
    def build(name, value, as_of, today, at=1):
        c = Case("single", today=today, name=name + ".xlsx")
        line = single(c, c.sheet("Cash"), "cash", "Cash at bank", 2, at, value, date=as_of)
        if at != 1:
            line.entries[0].date.r += 2
            c.sheets[0].get(3, at).r += 2
        return c
    a = build("cash", 1000.5, D(2026, 10, 1), D(2026, 11, 10))
    updated = build("cash (2)", 1200.5, D(2026, 11, 1), D(2026, 12, 10))
    same = build("cash (3)", 1200.5, D(2026, 11, 1), D(2026, 12, 20))
    moved = build("cash (4)", 1300.5, D(2026, 12, 1), D(2027, 1, 10), at=4)
    return "b-single_with_date", [dict(files=[a]), dict(files=[updated], previous=0), dict(files=[same], previous=1),
                                  dict(files=[moved], previous=2)], ["B.single_updated", "B.single_not_updated", "B.single_date_cell_moved"]


@case
def b_single_rule():
    def build(name, value, today):
        c = Case("single", today=today, name=name + ".xlsx")
        single(c, c.sheet("Cash"), "cash", "Cash at bank", 2, 1, value, rule="last_completed")
        return c
    first = build("cash", 1000.5, D(2026, 11, 10))
    first.lines["cash"].entries[0].state = "single_period_unconfirmed"
    a = build("cash", 1000.5, D(2026, 11, 10))
    unchanged = build("cash copy", 1000.5, D(2026, 12, 10))
    unchanged.lines["cash"].entries[0].state = "single_unchanged_without_date"
    ticked = build("cash copy", 1000.5, D(2026, 12, 10))
    changed = build("cash new", 1100.5, D(2026, 12, 10))
    return "b-single_without_date", [dict(files=[first]), dict(files=[a], previous=0, confirmed=[("cash", D(2026, 10, 1))]),
                                     dict(files=[unchanged], previous=1),
                                     dict(files=[ticked], previous=1, confirmed=[("cash", D(2026, 11, 1))]),
                                     dict(files=[changed], previous=1)], ["B.single_without_date", "EC.single_first_time"]


@case
def b_look_alike():
    a = opex("v18act_OPEX")
    b = Case("other", today=D(2026, 12, 10), name="OPEX_budget_2027.xlsx")
    s = b.sheet("OPEX 2026")
    across(b, s, [("section", "Plant"), ("ads", "Energy"), ("events", "Maintenance")], Y)
    b.lines.clear()
    b.metrics = a.metrics
    b.recognised = False
    return "b-similar_other_file", [dict(files=[a]), dict(files=[b], previous=0)], ["B.similar_file_refused"]


@case
def b_two_files():
    a = opex("v18act_OPEX")
    b, other = v2_of("OPEX 2026-11"), v2_of("OPEX 2026-11 (1)")
    other.modified = "2026-12-09T08:00:00Z"
    e = other.lines["rent"].entries[10]
    e.cell.v = round(e.value + 5, 2)
    for key in b.lines:
        hold(b, key, "files_disagree")  # Both files are held, so nothing of either is sent.
    return "b-two_files_disagree", [dict(files=[a]), dict(files=[b, other], previous=0)], ["B.two_files_disagree", "EC.two_files_disagree"]


@case
def b_two_files_agree():
    a = opex("v18act_OPEX")
    older, newest = v2_of("OPEX 2026-11"), v2_of("OPEX 2026-11 (1)")
    for line in older.lines.values():
        line.entries[10].cell.v = None  # Saved before November was filled in; everything else is the same.
    older.modified, newest.modified = "2026-12-01T08:00:00Z", "2026-12-08T08:00:00Z"
    # The newest is handed over second, so that neither the order nor the name picks it.
    return "b-two_files_agree", [dict(files=[a]), dict(files=[older, newest], previous=0, main=1)], ["EC.two_files_agree"]


@case
def b_same_again():
    return "b-same_file_again", [dict(files=[opex("v18act_OPEX")]), dict(files=[opex("v18act_OPEX")], previous=0)], ["B.same_file_again"]
