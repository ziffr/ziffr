# Writes the workbooks of spec 0147 and, from the same model, the truth they must be read as.
#   python3 generate.py                                  rewrites corpus/ (committed; .xls needs `pip install xlwt`)
#   python3 generate.py --out DIR                        the same into DIR (the self-check compares the two)
<<<<<<< HEAD
#   python3 generate.py --big                            rewrites big/ (committed): the large workbooks of big.py
=======
>>>>>>> origin/main
#   python3 generate.py --random N [--start S] --out DIR N seeded random workbooks with their variants (property tests, C)
# A failing seed becomes a fixed case: add it to regressions.json and rewrite the corpus.
# Standard library only for everything but .xls.
import argparse
<<<<<<< HEAD
import gzip
=======
>>>>>>> origin/main
import json
import pathlib
import shutil

import writers
<<<<<<< HEAD
from big import BIG
=======
>>>>>>> origin/main
from cases import CASES
from randomly import random_case

HERE = pathlib.Path(__file__).parent


def where(cell):
    return {"tab": cell.sheet.name, "cell": cell.a1}


def evidence(cell):
    raw = cell.v if cell.saved or cell.f is None else None
    return {**where(cell), "raw": raw, "formula": cell.f is not None, "saved": cell.saved}


def settings_out(settings):
    out = {}
    for k, v in settings.items():
        if isinstance(v, writers.Cell):
            out[k] = where(v)
        elif isinstance(v, dict):
            out[k] = settings_out(v)
        else:
            out[k] = v
    return out


# Held figures that the person may confirm: their value may be previewed.
CONFIRMABLE = ("formula_zero", "struck_through", "single_period_unconfirmed", "single_unchanged_without_date")


def expect(main, previous):
    """The truth of one version: what must be sent, what must be held, and what either may be."""
    if not main.recognised:
        return {"recognised": False, "values": [], "held": [], "may": []}
    values, held, may = [], [], []
    for key, line in main.lines.items():
        if line.held:
            held.append({"metric": key, "period": None, "reason": line.held, "required": True, "at": None})
            continue
        for e in line.entries:
            if e.role != "actual":
                continue
            item = {"metric": key, "period": e.period.isoformat()}
            if e.state:
                value = {"value": e.value} if e.state in CONFIRMABLE else {}
                held.append({**item, **value, "reason": e.state, "required": not e.may, "at": evidence(e.cell)})
                continue
            before = previous.get((key, e.period.isoformat()))
            row = {**item, "value": e.value, "change": "new" if before is None else "same" if before == e.value else "correction",
                   "at": evidence(e.cell), "dateAt": evidence(e.date) if e.date is not None else None}
            (may if e.may else values).append(row)
    return {"recognised": True, "values": values, "held": held, "may": may}


def render(c):
    f = c.fmt
    if f in ("xlsx", "xlsm", "gsheet"):
        return writers.xlsx(c.sheets, macro=f == "xlsm", shared_strings=f == "gsheet", external_link=c.external)
    if f == "ods":
        return writers.ods(c.sheets)
    if f == "xls":
        return writers.xls(c.sheets)
    return writers.csv(c.sheets, {"csv": "utf-8", "csv-1252": "cp1252", "csv-bom": "utf-8-sig"}[f])


def write_case(out, case_id, versions, traits, metrics=None, keep=None):
    first = versions[0]["files"][0]
    traits = traits or first.traits
    doc = {"id": case_id, "traits": traits, "metrics": {}, "places": [], "versions": []}
    for v in versions:
        for f in v["files"]:
            for key, m in f.metrics.items():
                doc["metrics"].setdefault(key, {**m, "id": len(doc["metrics"]) + 1})
    for key, line in first.lines.items():
        labelled = [where(x) for x in line.label.sheet.cells if (x.r == line.label.r or x.c == line.label.c)]
        doc["places"].append({"metric": key, "pick": where(line.pick), "label": where(line.label), "labelText": line.label.v,
                              "suggested": bool(line.suggested), "line": labelled, "settings": settings_out(line.settings)})
    sent = []  # per version: everything Ziffr has been sent once that version was read
    for i, v in enumerate(versions):
        previous = sent[v["previous"]] if v.get("previous") is not None else {}
        confirmed = [{"metric": m, "period": p.isoformat()} for m, p in v.get("confirmed", [])]
        main = v.get("main", 0)
        truth = expect(v["files"][main], previous)
        sent.append({**previous, **{(x["metric"], x["period"]): x["value"] for x in truth["values"]}})
        files = []
        for f in v["files"]:
            path = pathlib.Path(case_id) / ("v%d" % (i + 1)) / f.name
            data = render(f)
            (out / path).parent.mkdir(parents=True, exist_ok=True)
            if data is None:
                data = (keep / path).read_bytes()
            (out / path).write_bytes(data)
            files.append({"path": path.as_posix(), "name": f.name, "format": f.fmt, "modified": f.modified})
        doc["versions"].append({"files": files, "main": main, "today": v["files"][0].today.isoformat(), "previous": v.get("previous"),
                                "confirmed": confirmed, "property": v.get("property"), "expect": truth})
    return doc


<<<<<<< HEAD
def build(out, random=0, start=0, big=False):
    docs = []
    if big:
        for fn in BIG:
            made = fn()
            docs.append(write_case(out, made[0], made[1], made[2]))
    elif random:
=======
def build(out, random=0, start=0):
    docs = []
    if random:
>>>>>>> origin/main
        for seed in range(start, start + random):
            docs.append(write_case(out, "seed-%d" % seed, random_case(seed), ["C"]))
    else:
        for fn in CASES:
            made = fn()
            docs.append(write_case(out, made[0], made[1], made[2] if len(made) > 2 else None, keep=HERE / "corpus"))
        for seed in json.loads((HERE / "regressions.json").read_text()):
            docs.append(write_case(out, "seed-%d" % seed, random_case(seed), ["C"]))
    text = "[\n" + ",\n".join(json.dumps(d, ensure_ascii=False, separators=(",", ":"), sort_keys=True) for d in docs) + "\n]\n"
<<<<<<< HEAD
    if big:
        # Megabytes of truth: kept packed, with fixed bytes.
        (out / "truth.json.gz").write_bytes(gzip.compress(text.encode("utf-8"), mtime=0))
    else:
        (out / "truth.json").write_text(text, encoding="utf-8")
=======
    (out / "truth.json").write_text(text, encoding="utf-8")
>>>>>>> origin/main


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--random", type=int, default=0)
    ap.add_argument("--start", type=int, default=0)
    ap.add_argument("--out", type=pathlib.Path)
<<<<<<< HEAD
    ap.add_argument("--big", action="store_true")
    a = ap.parse_args()
    target = a.out or HERE / ("big" if a.big else "corpus")
    if not a.out:
        fresh = HERE / (target.name + ".new")
        build(fresh, big=a.big)
=======
    a = ap.parse_args()
    target = a.out or HERE / "corpus"
    if not a.out:
        fresh = HERE / "corpus.new"
        build(fresh)
>>>>>>> origin/main
        shutil.rmtree(target, ignore_errors=True)
        fresh.rename(target)
    else:
        target.mkdir(parents=True, exist_ok=True)
<<<<<<< HEAD
        build(target, a.random, a.start, a.big)
=======
        build(target, a.random, a.start)
>>>>>>> origin/main
