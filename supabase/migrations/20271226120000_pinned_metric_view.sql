-- Pinned Metrics (GLOSSARY: Pinned Metric, View): the View a person chose for a pinned Metric's card on their Home.
-- Null is Automatic (Home picks). It sits on the pin's own row, so unpinning, deleting the Metric and erasing the person
-- drop it too. Only the Views that read well on the small card; whether one fits the Metric today is decided by the core.
alter table pinned_metrics add column view text check (view in ('number', 'line', 'bars', 'gauge', 'control'));
