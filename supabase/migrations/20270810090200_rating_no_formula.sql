-- A Rating is recorded, never computed (GLOSSARY: Rating; spec 0122): it has no formula, so it is neither a Derived Metric nor a Total (a Total
-- holds the formula "{-}"). The core refuses first; this is the second wall. No existing row is a Rating (the kind is new in the migration before
-- these), so nothing is touched and the demo guard has nothing to refuse.
alter table metrics add constraint metrics_rating_no_formula
  check (kind <> 'rating' or formula is null);
