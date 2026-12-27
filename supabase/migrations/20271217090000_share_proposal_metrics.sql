-- Share Proposals gain Metrics and a role (spec 0134, section 5, ticket #3600; GLOSSARY: Share Proposal): a proposal names one
-- dashboard or up to 10 Metrics, and a Share may give Editor. A View Link stays a dashboard's, and only ever to look.
alter table share_proposals alter column dashboard_id drop not null;
alter table share_proposals add column metric_ids bigint[];
alter table share_proposals add column role text not null default 'viewer' check (role in ('viewer', 'editor'));
alter table share_proposals add constraint share_proposals_what check (
  (dashboard_id is not null and metric_ids is null)
  or (dashboard_id is null and kind = 'share' and coalesce(cardinality(metric_ids), 0) between 1 and 10));
alter table share_proposals add constraint share_proposals_link_role check (kind = 'share' or role = 'viewer');
