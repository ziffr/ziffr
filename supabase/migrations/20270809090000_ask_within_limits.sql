-- Asking within the day's limits, counted and saved in one transaction (ask-limits.ts). The core used to count the Actions of the
-- last 24 hours and insert afterwards, so asks made at the same moment could each pass the count and together pass the cap.
-- Here the asker (and, for a key or assistant, the assignee) is locked for the transaction first, so asks of one person queue up and each
-- counts the ones before it. The core seals the question's words and reserves the id before calling (the key is not in the database), and
-- passes the finished row; the delivery of the message stays in the core, after this returns an id. The locks are taken in a fixed order so
-- two people asking each other cannot wait on each other. Nothing here touches the demo's rows.
create or replace function ask_within_limits(p_row jsonb, p_asker_limit integer, p_assignee_limit integer) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_ws uuid := (p_row->>'workspace_id')::uuid;
  v_asker text := p_row->>'asker_id';
  v_assignee text := p_row->>'assignee_id';
  v_since timestamptz := now() - interval '24 hours';
  v_keys text[];
  v_k text;
  v_n integer;
  v_id bigint;
begin
  if v_ws is null or v_asker is null or v_assignee is null or p_asker_limit is null then raise exception 'Not a question'; end if;
  v_keys := array(select k from unnest(array['ask:' || v_ws || ':' || v_asker] || case when p_assignee_limit is not null then array['ask:' || v_ws || ':' || v_assignee] else array[]::text[] end) k order by k);
  foreach v_k in array v_keys loop perform pg_advisory_xact_lock(hashtextextended(v_k, 0)); end loop;
  select count(*) into v_n from actions where workspace_id = v_ws and asker_id::text = v_asker and created_at >= v_since;
  if v_n >= p_asker_limit then return jsonb_build_object('refused', 'asker', 'count', v_n); end if;
  if p_assignee_limit is not null then
    select count(*) into v_n from actions where workspace_id = v_ws and assignee_id::text = v_assignee and created_at >= v_since;
    if v_n >= p_assignee_limit then return jsonb_build_object('refused', 'assignee'); end if;
  end if;
  insert into actions select * from jsonb_populate_record(null::actions, p_row) returning id into v_id;
  return jsonb_build_object('id', v_id);
end $$;
revoke execute on function ask_within_limits(jsonb, integer, integer) from public, anon, authenticated;
