# The seeded random workbooks of spec 0147, test table C: traits of A and B combined at random, and for each the
# variants its properties compare. The truth still comes from the model, never from the product.
import copy
import datetime as dt
import random

from cases import hold, swap_rows
from layouts import D, Case, across, down, months, single

WORDS = ["Revenue", "Orders", "Ad spend", "Headcount", "Cash", "Churn", "Leads", "Tickets", "Rent", "Software", "Travel", "Signups"]


def base(seed):
    rng = random.Random(seed)
    today = D(2026, rng.randint(5, 12), rng.randint(2, 27))
    c = Case("seed", today=today, name="seed-%d.xlsx" % seed)
    words = rng.sample(WORDS, len(WORDS))
    shapes = rng.sample(["across", "down", "single"], rng.randint(1, 3))
    if rng.random() < 0.5 and "across" not in shapes:
        shapes[0] = "across"
    n = 0

    def take(count):
        nonlocal n
        out = [("m%d" % (n + i), words[n + i]) for i in range(count)]
        n += count
        return out

    number = rng.choice(["typed", "typed", "typed", "de_text", "en_text", "nbsp_text", "apos_text", "paren_text", "percent"])
    for shape in shapes:
        s = c.sheet("%s %d" % (shape.title(), len(c.sheets) + 1), hidden=rng.random() < 0.1)
        top, left = rng.randint(0, 4), rng.randint(0, 3)
        if shape == "across":
            periods = months(2026, 1, rng.randint(today.month, 12))
            traps = [(rng.choice(["YTD", "Total", "Q1", "Var %", "Plan sum"]), p) for p in rng.sample(periods, rng.randint(0, 3))]
            style = rng.choice(["date", "serial", "month_end", "de", "de_long", "fr", "es", "it", "iso"])
            across(c, s, [(k, w, {"number": number}) for k, w in take(rng.randint(1, 4))], periods, top=top, left=left,
                   style=style, two_row=rng.random() < 0.2, traps=traps, rng=rng)
        elif shape == "down":
            down(c, s, take(rng.randint(1, 3)), months(2026, 1, 12), top=top, left=left,
                 style=rng.choice(["date", "de_long", "iso"]), title="Figures" if rng.random() < 0.5 else None, number=number, rng=rng)
        else:
            k, w = take(1)[0]
            single(c, s, k, w, top, left, round(rng.uniform(10, 9999), 2), date=c.today.replace(day=1) - dt.timedelta(days=1))
            c.lines[k].entries[0].period = (c.today.replace(day=1) - dt.timedelta(days=1)).replace(day=1)
    for line in c.lines.values():
        for e in line.entries:
            # A typed 0 is a figure like any other; test table C2 also writes it as a formula that points to no cell.
            if number == "typed" and isinstance(e.cell.v, float) and rng.random() < 0.05:
                e.cell.v, e.value = 0.0, 0.0
            if isinstance(e.cell.v, float) and rng.random() < 0.3:
                e.cell.f = ["%r+0" % e.cell.v]
    return rng, c


def change_looks(rng, c):
    for s in c.sheets:
        for x in s.cells:
            if rng.random() < 0.1:
                x.look = rng.choice([{"fill": "FFF2CC"}, {"color": "C00000"}])
        last_row, last_col = max(x.r for x in s.cells), max(x.c for x in s.cells)
        s.hidden_rows.add(rng.randint(0, last_row))
        s.outline_rows.add(rng.randint(0, last_row))
        s.widths.update({rng.randint(0, last_col): rng.choice([0, 1, 2, 60])})


def move(rng, c):
    for s in c.sheets:
        s.insert("r", 0, rng.randint(1, 5))
        s.insert("c", 0, rng.randint(1, 4))
    rng.shuffle(c.sheets)
    lines = list(c.lines.values())
    rng.shuffle(lines)
    for a in lines:
        for b in lines:
            sa, sb = a.label.sheet, b.label.sheet
            # Two rows of one "across" table trade places.
            if a is not b and sa is sb and sa.name.startswith("Across") and a.label.c == b.label.c:
                swap_rows(sa, a.label.r, b.label.r)
                return


def damage(rng, c):
    key = rng.choice(sorted(c.lines))
    line = c.lines[key]
    s = line.label.sheet
    how = rng.choice(["rename", "twice", "break"])
    if how == "rename":
        line.label.v = line.label.v + " (old basis)"
        hold(c, key, "not_found")
    elif how == "twice":
        if s.name.startswith("Down"):
            at = line.label.c + 1
            s.insert("c", at, 1)
            for x in [x for x in s.cells if x.c == line.label.c and x.r >= line.label.r]:
                s.set(x.r, at, x.v, fmt=x.fmt)
        else:
            at = max(x.r for x in s.cells) + 1 if s.name.startswith("Single") else line.label.r + 1
            s.insert("r", at, 1)
            for x in [x for x in s.cells if x.r == line.label.r]:
                s.set(at, x.c, x.v, fmt=x.fmt)
        hold(c, key, "found_twice")
    else:
        e = [e for e in line.entries if e.role == "actual"][-1]
        e.cell.v, e.cell.f, e.state = "#REF!", ["#REF!+1"], "broken"


def swap_typed_and_formula(rng, c):
    for line in c.lines.values():
        for e in line.entries:
            if isinstance(e.cell.v, float):
                e.cell.f = None if e.cell.f else ["%r+0" % e.cell.v]


def random_case(seed):
    rng, first = base(seed)
    versions = [dict(files=[first], property="complete")]
    for prop, change in [("looks", change_looks), ("moves", move), ("damage", damage), ("swap", swap_typed_and_formula), ("again", None)]:
        other = copy.deepcopy(first)
        other.name = "seed-%d %s.xlsx" % (seed, prop)
        if change:
            change(rng, other)
        versions.append(dict(files=[other], property=prop, previous=0 if prop == "again" else None))
    return versions
