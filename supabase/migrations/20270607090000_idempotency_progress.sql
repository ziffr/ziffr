-- API batches that carry on after a crash (GLOSSARY: Access Key, Feed). A batch call keeps, with its Idempotency-Key,
-- the result of every item as it is taken, so a retry of a call that died half way carries on after the last item
-- instead of waiting a day (409) or recording the first items twice. Only the server writes `progress`: it holds the
-- same item results the stored answer holds, nothing more.
alter table api_idempotency
  add column progress jsonb check (progress is null or jsonb_typeof(progress) = 'array'),
  add column progress_at timestamptz,
  -- Who runs the call now: a taker gets a new owner, and the one that was running can then write no more progress.
  add column owner uuid,
  -- The Feed batch the call claimed, so a takeover releases the claim of a dead batch.
  add column feed_batch_id bigint,
  -- Whether the call claimed its values for the key's day (claim_batch_values, which sets this in the same transaction
  -- as the claim), so a taker whose first call died before claiming claims them itself.
  add column claimed boolean not null default false;

-- Adds one item's result as item number p_index (counted from 0), for the call that owns the key and only in order.
-- False when the key is no longer this owner's or the item is not the next one: the caller must stop.
create or replace function append_idempotency_progress(p_key bigint, p_idem text, p_owner uuid, p_index integer, p_result jsonb) returns boolean
language plpgsql set search_path = public as $$
declare
  hit integer;
begin
  update api_idempotency
     set progress = coalesce(progress, '[]'::jsonb) || jsonb_build_array(p_result), progress_at = now()
   where key_id = p_key and idempotency_key = p_idem and status is null and owner = p_owner
     and coalesce(jsonb_array_length(progress), 0) = p_index;
  get diagnostics hit = row_count;
  return hit = 1;
end $$;
revoke execute on function append_idempotency_progress(bigint, text, uuid, integer, jsonb) from public, anon, authenticated;

-- Decides, in one locked step, who takes over an unanswered key: the call with the same body when the first has made no
-- progress for p_stale seconds. Returns {progress, claimed}: the progress so far (an array, possibly empty) and whether
-- the dead call claimed its values, both read under the lock; makes p_owner the owner. Null
-- when the key is answered, has another body, or its call still makes progress. The Feed batch the dead call claimed
-- is released, with the items it took counted, and the taker claims the rest.
create or replace function take_over_idempotency(p_key bigint, p_idem text, p_hash text, p_owner uuid, p_stale integer) returns jsonb
language plpgsql set search_path = public as $$
declare
  found_row api_idempotency%rowtype;
  done jsonb;
begin
  perform pg_advisory_xact_lock(hashtext('ziffr-idempotency:' || p_key || ':' || p_idem));
  select * into found_row from api_idempotency where key_id = p_key and idempotency_key = p_idem for update;
  if not found or found_row.status is not null or found_row.body_hash <> p_hash
     or coalesce(found_row.progress_at, found_row.created_at) > now() - make_interval(secs => p_stale) then
    return null;
  end if;
  done := coalesce(found_row.progress, '[]'::jsonb);
  if found_row.feed_batch_id is not null then
    update feed_batches set finished_at = now(), taken = jsonb_array_length(done) where id = found_row.feed_batch_id and finished_at is null;
  end if;
  update api_idempotency set owner = p_owner, progress_at = now(), feed_batch_id = null where key_id = p_key and idempotency_key = p_idem;
  return jsonb_build_object('progress', done, 'claimed', found_row.claimed);
end $$;
revoke execute on function take_over_idempotency(bigint, text, text, uuid, integer) from public, anon, authenticated;

-- Claims p_items values of the key's day for the call that owns the key row AND marks the row claimed, in one
-- transaction, so a claim is never counted without the flag nor twice for one batch. The row is locked first, which
-- also makes a taker's takeover wait and then see the flag. Returns the claim's id; -1 when the day's limit would be
-- crossed (nothing claimed); -2 when the row is not this owner's or already claimed (nothing claimed).
create or replace function claim_batch_values(p_key bigint, p_idem text, p_owner uuid, p_items integer, p_limit integer) returns bigint
language plpgsql set search_path = public as $$
declare
  hit uuid;
  claim bigint;
begin
  select owner into hit from api_idempotency
   where key_id = p_key and idempotency_key = p_idem and status is null and owner = p_owner and not claimed for update;
  if not found then return -2; end if;
  claim := claim_key_values(p_key, p_items, p_limit);
  if claim > 0 then
    update api_idempotency set claimed = true where key_id = p_key and idempotency_key = p_idem;
  end if;
  return claim;
end $$;
revoke execute on function claim_batch_values(bigint, text, uuid, integer, integer) from public, anon, authenticated;
grant execute on function claim_batch_values(bigint, text, uuid, integer, integer) to service_role;
