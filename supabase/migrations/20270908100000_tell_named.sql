-- Which Metrics the words of an arrivals message name (issue #3510), kept on the Delivery itself and written with the
-- words. tell_message_rows goes with a deleted Metric or Workflow, but the words stay, so it cannot say who may read them.
-- No foreign key on purpose: the id of a deleted Metric has to remain, and hides the message.
alter table deliveries add column tell_named bigint[];
