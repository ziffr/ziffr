-- A Showcase Workspace holds nothing that reaches outside (spec 0098; follow-up of #2408). The core already refuses most of
-- these writes; the database now does too, so that a write path added later cannot send from a Showcase Workspace or claim a
-- domain for it. workspace_billing stays held: a trigger on memberships makes its row, and it only names who would pay.
create trigger showcase_refuses before insert or update of workspace_id on publisher_domains for each row execute function showcase_refuses();
create trigger showcase_refuses before insert or update of workspace_id on recipient_invitation_emails for each row execute function showcase_refuses();
create trigger showcase_refuses before insert or update of workspace_id on release_list_recipients for each row execute function showcase_refuses();
create trigger showcase_refuses before insert or update of workspace_id on release_notice_emails for each row execute function showcase_refuses();
create trigger showcase_refuses before insert or update of workspace_id on test_message_sends for each row execute function showcase_refuses();
create trigger showcase_refuses before insert or update of workspace_id on webhook_inbound_claims for each row execute function showcase_refuses();

-- A profile cannot be made the Contact of a Showcase Workspace (before, only of a Practice Workspace was refused).
create or replace function made_up_person_fixed() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' and new.made_up_in is distinct from old.made_up_in then
    raise exception using errcode = 'ZF4P0', message = 'practice_mark_is_fixed';
  end if;
  if tg_op = 'INSERT' and new.made_up_in is not null and not (is_practice_workspace(new.made_up_in) or is_showcase_workspace(new.made_up_in)) then
    raise exception using errcode = 'ZF4P2', message = 'practice_refused:profiles';
  end if;
  if new.contact_workspace is not null and (is_practice_workspace(new.contact_workspace) or is_showcase_workspace(new.contact_workspace)) then
    raise exception using errcode = 'ZF4P2', message = 'practice_refused:profiles';
  end if;
  return new;
end $$;
