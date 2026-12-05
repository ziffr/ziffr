-- Heads-ups on an Offered Metric (spec 0088 ticket 10, #1999; GLOSSARY: Heads-up, Offer, Offered Metric).
--
-- A pair of the TARGET Workspace may name one Metric of its own and one Metric another Workspace offers to it. The row stays in the
-- target's `heads_up_pairs` (workspace_id = the target) and says where the offered Metric lives in `source_workspace_id`; null is
-- an ordinary pair, which the old rule still holds to (both Metrics are the Workspace's). Nothing in the row is a value of the
-- source: it is derived data (how two series move together), so it is a copy of something about a number, and it must end with
-- the Offer.
--
-- The database refuses, whatever writes the row, a pair that names a foreign Metric without a LIVE Offer of exactly that Metric
-- to exactly that target (not withdrawn, the target still accepts Offers, the Metric is the source's and not archived), a pair
-- of two foreign Metrics, and an offered pair that is moved to other Metrics or Workspaces. The Offer row is read FOR SHARE, so
-- an Offer cannot be withdrawn between the check and the write.
--
-- It also PURGES: the moment an Offer is withdrawn or removed, or the target stops accepting Offers, in the same transaction,
-- every pair that names the Metric of that Offer goes (so no pair names an Offered Metric after the Offer ended, even when nobody
-- reads anything). A Metric deleted takes its pairs with it (on delete cascade, as before) and so does a Workspace.
-- An Offer whose maker lost the right ends at the next scan (the scan refreshes only what is still served); until then, and for an archived Metric, those pairs
-- are hidden by the core at every read (heads-up-offered), and an archived Metric's pairs are kept and come back when the cause passes.
--
-- Refusal code: ZF498.

-- No foreign key: a second one to workspaces would make PostgREST embeds between workspaces and this table ambiguous. The row goes with its Offer (the triggers below), and an Offer goes with either Workspace.
alter table heads_up_pairs add column source_workspace_id uuid;
alter table heads_up_pairs add constraint heads_up_pairs_source_other check (source_workspace_id is null or source_workspace_id <> workspace_id);
create index heads_up_pairs_source on heads_up_pairs (workspace_id) where source_workspace_id is not null;

create or replace function heads_up_pairs_same_workspace() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' and (old.source_workspace_id is not null or new.source_workspace_id is not null)
     and (new.workspace_id is distinct from old.workspace_id or new.metric_a is distinct from old.metric_a or new.metric_b is distinct from old.metric_b
          or new.source_workspace_id is distinct from old.source_workspace_id) then
    raise exception 'A pair with an Offered Metric is never moved' using errcode = 'ZF498';
  end if;
  if new.source_workspace_id is null then
    if (select count(*) from metrics where id in (new.metric_a, new.metric_b) and workspace_id = new.workspace_id) <> 2 then
      raise exception 'A pair of Metrics must belong to its Workspace';
    end if;
    return new;
  end if;
  -- One Metric of the target's own, and the other the one live Offer of this source to this target names.
  if (select count(*) from metrics where id in (new.metric_a, new.metric_b) and workspace_id = new.workspace_id) <> 1 then
    raise exception 'A pair with an Offered Metric has one Metric of its own Workspace' using errcode = 'ZF498';
  end if;
  -- Locking only the Offer row is enough: set_accepts_offers also withdraws every live Offer, and only the service role can set accepts_offers=false by a raw update.
  perform 1 from offers o
    join workspaces t on t.id = o.target_workspace_id
    join metrics m on m.id = o.metric_id and m.workspace_id = o.source_workspace_id and m.archived_at is null
    where o.target_workspace_id = new.workspace_id and o.source_workspace_id = new.source_workspace_id
      and o.metric_id in (new.metric_a, new.metric_b) and o.withdrawn_at is null and t.accepts_offers
    for share of o;
  if not found then
    raise exception 'No live Offer of this Metric to this Workspace' using errcode = 'ZF498';
  end if;
  return new;
end $$;
revoke execute on function heads_up_pairs_same_workspace() from public, anon, authenticated;

-- Purge on end: an Offer withdrawn or removed, or a target that stops accepting Offers, takes its pairs with it, in the same transaction.
create function purge_offered_heads_up_pairs() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_table_name = 'offers' then
    delete from heads_up_pairs where workspace_id = old.target_workspace_id and source_workspace_id = old.source_workspace_id and old.metric_id in (metric_a, metric_b);
    return old;
  end if;
  delete from heads_up_pairs where workspace_id = new.id and source_workspace_id is not null;
  return new;
end $$;
revoke execute on function purge_offered_heads_up_pairs() from public, anon, authenticated;
create trigger offers_purge_heads_up_pairs_withdrawn after update of withdrawn_at on offers
  for each row when (old.withdrawn_at is null and new.withdrawn_at is not null) execute function purge_offered_heads_up_pairs();
create trigger offers_purge_heads_up_pairs_removed after delete on offers
  for each row execute function purge_offered_heads_up_pairs();
create trigger workspaces_purge_heads_up_pairs after update of accepts_offers on workspaces
  for each row when (old.accepts_offers and not new.accepts_offers) execute function purge_offered_heads_up_pairs();
