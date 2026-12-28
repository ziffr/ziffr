-- Feed Proposals (GLOSSARY: Feed Proposal, spec 0142): only the first few refused tries of an issued code reach the Audit
-- Log, so that whoever knows a proposal's number cannot fill it. A new code starts again at none.
alter table feed_proposals add column claim_audits smallint not null default 0;

-- Counts one refused try and says whether it is one of the first p_max of the code that stands.
create function count_feed_claim_audit(p_id bigint, p_code_hash text, p_max int) returns boolean language sql set search_path = public as $$
  with counted as (
    update feed_proposals set claim_audits = claim_audits + 1
    where id = p_id and code_hash = p_code_hash and status = 'confirmed' and claim_audits < p_max
    returning 1
  )
  select exists (select 1 from counted);
$$;
revoke all on function count_feed_claim_audit(bigint, text, int) from public, anon, authenticated;
grant execute on function count_feed_claim_audit(bigint, text, int) to service_role;
