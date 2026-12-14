-- How a Feed updates (spec 0110, ticket 7): a Feed is in State mode (its newest set of values for a period replaces its earlier set)
-- or Events mode (every value stays, as before). Every Feed that exists keeps Events; core makes new Feeds State.
alter table feeds add column update_mode text not null default 'events' check (update_mode in ('state', 'events'));

-- A State set is kept as one summary (the eight summary parts, one live Raw Record each) marked with its Feed, and a keyed
-- fingerprint of its sorted values (an HMAC under a key of the Workspace, made in core: never a plain hash of values).
alter table raw_records add column feed_id text, add column set_fingerprint text;
create index raw_records_feed_set on raw_records (metric_id, period_start, feed_id) where feed_id is not null and state = 'live';

-- The fingerprint of the last set a Feed sent for a period (core compares a resend with it; never sent anywhere). Core only: no policy.
-- There is no workspace_id on purpose: the table holds no values (a keyed fingerprint only), is written only by record_feed_set and deleted with its
-- Feed or Metric, so the lists that go by workspace_id (the demo guard and its registry, Showcase tables) skip it. edit_noticed marks that the
-- Owners were told once that a person changed the period and the Feed's changed set was therefore not used.
create table feed_set_marks (
  feed_id text not null references feeds(person_id) on delete cascade,
  metric_id int not null references metrics(id) on delete cascade,
  period_start date not null,
  fingerprint text not null,
  updated_at timestamptz not null default now(),
  edit_noticed boolean not null default false,
  primary key (feed_id, metric_id, period_start)
);
alter table feed_set_marks enable row level security;
revoke all on table feed_set_marks from public, anon, authenticated;

-- Records a Feed's State set with the period's new figure, in one transaction: the Recording as record_value_checked makes it,
-- the Feed's earlier set superseded, the new set's parts live. p_set: { feed_id, fingerprint, expect_live, expect_max, id (first part id),
-- parts: [{ id, part, value, value_sealed }] } (no parts: the Feed's set is only removed). The other Feeds' sets and every
-- person's values are not touched. Not callable by browsers: core only.
create or replace function public.record_feed_set(
  p_metric int, p_period date, p_op text, p_new_id bigint, p_value numeric, p_value_sealed text, p_submitter text, p_source text,
  p_access_key bigint, p_imported boolean, p_expect_id bigint, p_expect_count int, p_expect_value text, p_expect_rows int, p_rows jsonb,
  p_entered_by text, p_hold jsonb, p_fits boolean, p_set jsonb
) returns bigint language plpgsql security definer set search_path = public as $$
declare v_id bigint; v_ws uuid; v_live int; v_max bigint; v_was text; v_rec bigint; v_write bigint;
begin
  if p_set is null or jsonb_typeof(p_set) <> 'object' or (p_set->>'feed_id') is null then raise exception 'Not a Feed set.'; end if;
  select coalesce(max(id), 0) into v_rec from value_recordings where metric_id = p_metric and period_start = p_period;
  v_id := public.record_value_checked(p_metric, p_period, p_op, p_new_id, p_value, p_value_sealed, p_submitter, p_source, p_access_key, p_imported, p_expect_id, p_expect_count, p_expect_value, p_expect_rows, p_rows, p_entered_by, p_hold, p_fits, null);
  select workspace_id into v_ws from metrics where id = p_metric;
  select count(*), coalesce(max(r.id), 0) into v_live, v_max from raw_records r where r.metric_id = p_metric and r.period_start = p_period and r.state = 'live';
  if v_live is distinct from (p_set->>'expect_live')::int or v_max is distinct from (p_set->>'expect_max')::bigint then
    raise exception 'The period''s raw records changed meanwhile.' using errcode = 'ZF409';
  end if;
  v_write := (p_set->>'id')::bigint;
  v_was := current_setting('ziffr.demo_seed', true);
  perform set_config('ziffr.demo_seed', 'on', true);
  update raw_records set state = 'superseded', left_at_write = v_write
    where metric_id = p_metric and period_start = p_period and state = 'live' and feed_id = p_set->>'feed_id';
  insert into raw_records (id, workspace_id, metric_id, period_start, value, value_sealed, state, source, summary_part, write_id, feed_id, set_fingerprint)
    overriding system value
    select (x->>'id')::bigint, v_ws, p_metric, p_period, (x->>'value')::numeric, x->>'value_sealed', 'live', p_source, x->>'part', v_write, p_set->>'feed_id', p_set->>'fingerprint'
      from jsonb_array_elements(coalesce(p_set->'parts', '[]'::jsonb)) x;
  perform set_config('ziffr.demo_seed', coalesce(v_was, ''), true);
  -- The last set the Feed sent for the period, kept apart from the rows: a Correction, a person's value that supersedes the rows, or the Lock's
  -- clean-up takes the rows away, and the Feed's routine resend of the same set must not then be written again (it would count twice).
  if p_set->>'fingerprint' is null then
    delete from feed_set_marks where feed_id = p_set->>'feed_id' and metric_id = p_metric and period_start = p_period;
  else
    insert into feed_set_marks (feed_id, metric_id, period_start, fingerprint) values (p_set->>'feed_id', p_metric, p_period, p_set->>'fingerprint')
      on conflict (feed_id, metric_id, period_start) do update set fingerprint = excluded.fingerprint, updated_at = now(), edit_noticed = false;
  end if;
  update value_recordings set raw_write_id = v_write where id = (select max(x.id) from value_recordings x where x.metric_id = p_metric and x.period_start = p_period) and id > v_rec;
  return v_id;
end $$;
revoke execute on function public.record_feed_set(int, date, text, bigint, numeric, text, text, text, bigint, boolean, bigint, int, text, int, jsonb, text, jsonb, boolean, jsonb) from public, anon, authenticated;
grant execute on function public.record_feed_set(int, date, text, bigint, numeric, text, text, text, bigint, boolean, bigint, int, text, int, jsonb, text, jsonb, boolean, jsonb) to service_role;

-- A period that holds a live Feed set is never rolled up, at the Lock or at night: the set is itself one summary, and a roll-up would take
-- it for the period's old summary, delete it and count it twice when the Feed sent it again. Redefines the functions of 20270718000000.
create or replace function public.roll_up_period(p_metric int, p_period date, p_expect_live int, p_expect_max bigint, p_fold jsonb, p_locked boolean default false) returns boolean
language plpgsql security definer set search_path = public as $$
declare v_ws uuid; v_state text; v_live int; v_max bigint; v_was text;
begin
  perform pg_advisory_xact_lock(p_metric, hashtext('add_to_observation:' || p_period::text));
  select state into v_state from period_states where metric_id = p_metric and period_start = p_period;
  if coalesce(v_state = 'locked', false) is distinct from coalesce(p_locked, false) then return false; end if;
  if exists (select 1 from raw_records r where r.metric_id = p_metric and r.period_start = p_period and r.state = 'live' and r.feed_id is not null) then return false; end if;
  select workspace_id into v_ws from metrics where id = p_metric;
  select count(*), coalesce(max(r.id), 0) into v_live, v_max from raw_records r where r.metric_id = p_metric and r.period_start = p_period and r.state = 'live';
  if v_live is distinct from p_expect_live or v_max is distinct from p_expect_max then return false; end if;
  v_was := current_setting('ziffr.demo_seed', true);
  perform set_config('ziffr.demo_seed', 'on', true);
  perform public.apply_fold(v_ws, p_metric, p_period, p_fold, 0, 'roll-up');
  perform set_config('ziffr.demo_seed', coalesce(v_was, ''), true);
  return true;
end $$;

create or replace function public.rollup_candidates(p_after_metric int, p_after_period date, p_limit int)
returns table (metric_id int, period_start date, locked boolean) language sql stable security definer set search_path = public as $$
  select distinct r.metric_id, r.period_start, coalesce(ps.state = 'locked', false) as locked
    from raw_records r
    left join period_states ps on ps.metric_id = r.metric_id and ps.period_start = r.period_start
   where (r.period_start, r.metric_id) > (p_after_period, p_after_metric)
     and ((ps.state is distinct from 'locked' and r.state = 'live' and r.summary_part is null
           and not exists (select 1 from raw_records f where f.metric_id = r.metric_id and f.period_start = r.period_start and f.state = 'live' and f.feed_id is not null))
       or (ps.state = 'locked' and ps.updated_at < now() - interval '1 day'
           and (r.state <> 'live' or (r.summary_part is null
                and not exists (select 1 from raw_records f where f.metric_id = r.metric_id and f.period_start = r.period_start and f.state = 'live' and f.feed_id is not null)))))
   order by r.period_start, r.metric_id
   limit p_limit
$$;
revoke all on function public.roll_up_period(int, date, int, bigint, jsonb, boolean) from public, anon, authenticated;
grant execute on function public.roll_up_period(int, date, int, bigint, jsonb, boolean) to service_role;
revoke all on function public.rollup_candidates(int, date, int) from public, anon, authenticated;
grant execute on function public.rollup_candidates(int, date, int) to service_role;
