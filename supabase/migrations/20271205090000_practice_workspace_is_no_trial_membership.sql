-- A Practice Workspace never counts for the trial rule (GLOSSARY: Practice Workspace, Trial Workspace). Every newcomer
-- gets one at their first sign-in and owns it, so "belongs to a Workspace and owns no running trial" refused every new
-- person their first trial. As before (20270304000000) but for that one test. The three of a trial and the
-- Installation's cap count only Workspaces with a trial's end, which a Practice Workspace can never have
-- (constraint workspaces_practice_alone). No demo row is touched.
create or replace function trial_workspace_place(p_person text, p_max int, out answer text, out trial uuid, out ends_at timestamptz, out holds int)
language plpgsql security definer set search_path = public as $$
begin
  holds := 0;
  if exists (select 1 from memberships m join workspaces w on w.id = m.workspace_id where m.user_id = p_person and w.practice_for is null) then
    -- Their running trial, the one that ends first where there are several: nobody gains time.
    select coalesce(w.trial_group, w.id), w.trial_ends_at into trial, ends_at
      from memberships m join workspaces w on w.id = m.workspace_id
      where m.user_id = p_person and m.role = 'owner' and w.trial_ends_at > now() and w.deleting_at is null
      order by w.trial_ends_at, w.created_at, w.id
      limit 1;
    if trial is null then answer := 'taken'; return; end if;
    select greatest(
        (select count(*) from memberships m join workspaces w on w.id = m.workspace_id
           where m.user_id = p_person and m.role = 'owner' and w.trial_ends_at is not null and w.closed_because is distinct from 'cancelled'),
        (select count(*) from workspaces w
           where coalesce(w.trial_group, w.id) = trial and w.trial_ends_at is not null and w.closed_because is distinct from 'cancelled'))
      into holds;
    if holds >= 3 then answer := 'three'; return; end if;
  end if;
  if (select count(*) from workspaces w where w.trial_ends_at > now()) >= p_max then answer := 'full'; return; end if;
  answer := 'ok';
end;
$$;

revoke execute on function trial_workspace_place(text, int) from public, anon, authenticated;
grant execute on function trial_workspace_place(text, int) to service_role;
