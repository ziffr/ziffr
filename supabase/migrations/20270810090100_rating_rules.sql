-- A Rating takes one check-in per period (GLOSSARY: Rating; spec 0122): its Submission Rule is overwrite or reject, and its In-period Aggregation
-- last or first, so a Step is never added to another. The core refuses anything else first; this is the second wall. No existing row is a
-- Rating, so nothing is touched and the demo guard has nothing to refuse.
alter table metrics add constraint metrics_rating_one_checkin
  check (kind <> 'rating' or (submission_rule in ('overwrite', 'reject') and in_period_aggregation in ('last', 'first')));
