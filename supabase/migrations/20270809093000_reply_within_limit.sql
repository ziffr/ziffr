-- A reply made through an Access Key is saved only while the day's limit is not used up, counted and saved in one transaction (the
-- twin of ask_within_limits: it locks the author, so replies made at the same moment cannot all pass the count). It counts all of the
-- author's replies of the last 24 hours, since a reply carries no key. Saves only the columns a reply has; the words arrive sealed.
create or replace function reply_within_limit(p_row jsonb, p_limit integer) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_ws uuid := (p_row->>'workspace_id')::uuid;
  v_author text := p_row->>'author_id';
  v_n integer;
  v_id bigint;
begin
  if v_ws is null or v_author is null or p_limit is null then raise exception 'Not a reply'; end if;
  perform pg_advisory_xact_lock(hashtextextended('reply:' || v_ws || ':' || v_author, 0));
  select count(*) into v_n from thread_messages where workspace_id = v_ws and author_id::text = v_author and created_at >= now() - interval '24 hours';
  if v_n >= p_limit then return jsonb_build_object('refused', 'author', 'count', v_n); end if;
  insert into thread_messages (id, workspace_id, action_id, author_id, body, correction_value, correction_value_sealed, correction_status, via, via_webhook_id)
  select r.id, r.workspace_id, r.action_id, r.author_id, r.body, r.correction_value, r.correction_value_sealed, r.correction_status, r.via, r.via_webhook_id
  from jsonb_populate_record(null::thread_messages, p_row) r
  returning id into v_id;
  return jsonb_build_object('id', v_id);
end $$;
revoke execute on function reply_within_limit(jsonb, integer) from public, anon, authenticated;
