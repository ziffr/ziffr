-- A State Feed's call takes up to 20,000 items (spec 0110), but feed_batches still allowed 500, so every larger call failed.
-- An Events call keeps its 500: the route and the core refuse more.
alter table feed_batches drop constraint feed_batches_items_check;
alter table feed_batches add constraint feed_batches_items_check check (items between 1 and 20000);
alter table feed_batches drop constraint feed_batches_taken_check;
alter table feed_batches add constraint feed_batches_taken_check check (taken between 0 and 20000);

-- Like append_idempotency_progress, for several results at once: the progress is rewritten on each append, so one append
-- per item of 20,000 would rewrite it 20,000 times.
create or replace function append_idempotency_progress_many(p_key bigint, p_idem text, p_owner uuid, p_index integer, p_results jsonb) returns boolean
language plpgsql set search_path = public as $$
declare
  hit integer;
begin
  if jsonb_typeof(p_results) is distinct from 'array' then raise exception 'Results come as a list.'; end if;
  update api_idempotency
     set progress = coalesce(progress, '[]'::jsonb) || p_results, progress_at = now()
   where key_id = p_key and idempotency_key = p_idem and status is null and owner = p_owner
     and coalesce(jsonb_array_length(progress), 0) = p_index;
  get diagnostics hit = row_count;
  return hit = 1;
end $$;
revoke execute on function append_idempotency_progress_many(bigint, text, uuid, integer, jsonb) from public, anon, authenticated;
grant execute on function append_idempotency_progress_many(bigint, text, uuid, integer, jsonb) to service_role;
