-- The Analysis Canvas on an Offered Metric (spec 0088 ticket 9, #1998; GLOSSARY: Analysis Canvas, Offer, Offered Metric).
--
-- Why a table of its own: a database trigger (workspace_from_parent, 20261114110000) puts every `analysis_canvas` row into the
-- Metric's own Workspace, whatever the writer passed, so a canvas of the TARGET holding a SOURCE Metric would write into the
-- source. This table keeps such a row in the target and keeps `analysis_canvas` exactly as it was (own Metrics only).
--
-- A row holds no value, only "this person has this offered Metric on their canvas": the numbers are read live through the one
-- offered read function with audience `member`. It names the specific Offer (`offer_id`): when that Offer is withdrawn or
-- replaced the row no longer counts, and a new Offer never revives it (the person adds the Metric again).
--
-- The database refuses (ZF497) a row without a LIVE Offer of exactly this Metric to exactly this Workspace, a target that
-- does not accept Offers, a Metric that is archived or no longer the source's, a demo Workspace, or a person who is not a
-- non-Guest member. `source_workspace_id` and `offer_id` are taken from the locked Offer row, never from the writer.
-- Service role only: RLS on, nothing granted. Leaving the Workspace removes a person's rows
-- by a trigger on memberships, NOT a composite foreign key: PostgREST reads a table with foreign keys to two tables as a junction
-- between them, so a key to memberships made every embed memberships -> workspaces ambiguous ("The Roles could not be read").
create table offered_canvas (
  user_id text not null references profiles(id) on delete cascade,
  workspace_id uuid not null references workspaces(id) on delete cascade,
  source_workspace_id uuid not null references workspaces(id) on delete cascade,
  metric_id integer not null references metrics(id) on delete cascade,
  offer_id uuid not null references offers(id) on delete cascade,
  position integer not null default 0,
  explains boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (user_id, workspace_id, metric_id),
  check (source_workspace_id <> workspace_id)
);
create unique index offered_canvas_one_explains on offered_canvas (user_id, workspace_id) where explains;
create index on offered_canvas (offer_id);
alter table offered_canvas enable row level security;
revoke all on table offered_canvas from public, anon, authenticated;

insert into demo_closed_tables (table_name, reason) values
  ('offered_canvas', 'The demo takes no part in an Offer (spec 0088), so no canvas of it can hold an Offered Metric.')
on conflict (table_name) do nothing;
insert into person_references (table_name, column_name, treatment, erasing) values
  ('offered_canvas', 'user_id', 'erased', 'row')
on conflict (table_name, column_name) do nothing;
-- The demo guard refuses every write in the demo Workspace; offered_canvas_guard below also refuses it with its own words.
select attach_demo_guard('offered_canvas');

create function offered_canvas_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  o record;
begin
  if tg_op = 'UPDATE' then
    -- What a row names never changes; only the order and the mark to explain do.
    if new.user_id is distinct from old.user_id or new.workspace_id is distinct from old.workspace_id
       or new.source_workspace_id is distinct from old.source_workspace_id or new.metric_id is distinct from old.metric_id
       or new.offer_id is distinct from old.offer_id then
      raise exception 'A canvas row on an Offered Metric is never moved' using errcode = 'ZF497';
    end if;
    return new;
  end if;
  if new.workspace_id = 'd3e00000-0000-4000-8000-000000000001'::uuid then
    raise exception 'The demo takes no part in an Offer' using errcode = 'ZF497';
  end if;
  select ofr.id, ofr.source_workspace_id into o
    from offers ofr
    join workspaces t on t.id = ofr.target_workspace_id and t.accepts_offers
    join metrics m on m.id = ofr.metric_id and m.workspace_id = ofr.source_workspace_id and m.archived_at is null
    where ofr.metric_id = new.metric_id and ofr.target_workspace_id = new.workspace_id and ofr.withdrawn_at is null
    for share of ofr;
  if not found then
    raise exception 'No live Offer of this Metric to this Workspace' using errcode = 'ZF497';
  end if;
  if not exists (select 1 from memberships where workspace_id = new.workspace_id and user_id = new.user_id and role <> 'guest') then
    raise exception 'Only a member of the Workspace keeps an Offered Metric on a canvas' using errcode = 'ZF497';
  end if;
  new.source_workspace_id := o.source_workspace_id;
  new.offer_id := o.id;
  return new;
end $$;
revoke execute on function offered_canvas_guard() from public, anon, authenticated;
create trigger offered_canvas_guard before insert or update on offered_canvas
  for each row execute function offered_canvas_guard();

-- A person who leaves the Workspace (or is removed from it) takes their canvas rows on Offered Metrics with them.
create function offered_canvas_leaves() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  delete from offered_canvas where workspace_id = old.workspace_id and user_id = old.user_id;
  return old;
end $$;
revoke execute on function offered_canvas_leaves() from public, anon, authenticated;
create trigger offered_canvas_leaves after delete on memberships
  for each row execute function offered_canvas_leaves();
