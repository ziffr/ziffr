-- Colleagues before the first value (spec 0040, ADR 0015 as amended; GLOSSARY: Trial Workspace, Waiting Submitter).
-- In a trial, people at the Owner's company email domain may be invited before the Owner has a value of their own.
-- Anyone else named as a Submitter waits: written down, nothing sent, invited once the trial opens.

-- Mail providers anyone may register at: never a company domain. Kept equal to PUBLIC_DOMAINS in packages/core/src/invitations.ts (a test checks it).
create function public_mail_domains() returns text[] language sql immutable as $$
  select array['gmail.com', 'googlemail.com', 'outlook.com', 'outlook.de', 'hotmail.com', 'hotmail.de', 'live.com', 'msn.com', 'yahoo.com', 'yahoo.de', 'ymail.com', 'icloud.com', 'me.com', 'mac.com', 'gmx.de', 'gmx.net', 'gmx.at', 'gmx.ch', 'web.de', 'freenet.de', 'posteo.de', 'mailbox.org', 'proton.me', 'protonmail.com', 'pm.me', 'aol.com', 'mail.com', 't-online.de', 'yandex.com', 'yandex.ru', 'mail.ru', 'qq.com', '163.com', 'zoho.com', 'fastmail.com', 'tutanota.com', 'tuta.io', 'hey.com', 'bluewin.ch', 'orange.fr', 'free.fr', 'libero.it', 'seznam.cz', 'wp.pl', 'o2.pl', 'rocketmail.com', 'comcast.net', 'verizon.net', 'att.net', 'sbcglobal.net', 'bellsouth.net', 'cox.net', 'charter.net', 'earthlink.net', 'btinternet.com', 'sky.com', 'virginmedia.com', 'talktalk.net', 'ntlworld.com', 'blueyonder.co.uk', 'wanadoo.fr', 'sfr.fr', 'laposte.net', 'neuf.fr', 'bbox.fr', 'alice.it', 'virgilio.it', 'tin.it', 'tiscali.it', 'fastwebnet.it', 'arcor.de', 'vodafone.de', 'online.de', 'kabelmail.de', 'ewetel.net', 'email.de', 'mail.de', 'telenet.be', 'skynet.be', 'ziggo.nl', 'kpnmail.nl', 'planet.nl', 'home.nl', 'xs4all.nl', 'telia.com', 'bigpond.com', 'bigpond.net.au', 'optusnet.com.au', 'shaw.ca', 'rogers.com', 'sympatico.ca', 'videotron.ca', 'uol.com.br', 'bol.com.br', 'terra.com.br', 'rediffmail.com', 'naver.com', 'daum.net', 'hanmail.net', '126.com', 'sina.com', 'sohu.com', 'yeah.net', 'foxmail.com', 'bk.ru', 'list.ru', 'inbox.ru', 'ya.ru', 'rambler.ru', 'ukr.net', 'interia.pl', 'onet.pl', 'centrum.cz', 'email.cz', 'abv.bg', 'sunrise.ch', 'aon.at', 'a1.net', 'chello.at', 'inbox.com', 'tutanota.de', 'tutamail.com', 'keemail.me', 'duck.com', 'privaterelay.appleid.com', 'startmail.com', 'runbox.com', 'hushmail.com']::text[]
$$;

-- The list, and the providers with a domain per country: the same rule as isPublicDomain() in invitations.ts.
create function is_public_mail_domain(p text) returns boolean language sql immutable as $fn$
  select p = any (public_mail_domains()) or p ~ '^(hotmail|live|outlook|yahoo|ymail|gmx|msn|aol|yandex)\.([a-z]{2,3}|(co|com)\.[a-z]{2})$'
$fn$;
grant execute on function is_public_mail_domain(text) to service_role;

-- The company domain of a Workspace's Owner: of an address they proved by signing in (an emailed link or Google), never one only typed; null for a free-mail address.
create function trial_company_domain(p_workspace uuid) returns text language sql stable security definer set search_path = public as $$
  select lower(split_part(u.email, '@', 2)) from memberships m
    join profiles p on p.id = m.user_id
    join auth.users u on u.id::text = p.auth_user_id::text
  where m.workspace_id = p_workspace and m.role = 'owner' and u.email_confirmed_at is not null
    and u.raw_app_meta_data->>'provider' in ('email', 'google') and u.email like '%_@_%'
    and not is_public_mail_domain(lower(split_part(u.email, '@', 2)))
  order by m.user_id limit 1
$$;
revoke execute on function trial_company_domain(uuid) from public, anon, authenticated;
grant execute on function trial_company_domain(uuid) to service_role;
grant execute on function trial_owner_has_a_value(uuid) to service_role;
grant execute on function public_mail_domains() to service_role;

create or replace function people_in_trial() returns trigger
language plpgsql security definer set search_path = public as $$
declare ends timestamptz; joining text;
begin
  -- The row is locked only for a trial: other Workspaces' joins and invitations never wait here.
  select trial_ends_at into ends from workspaces where id = new.workspace_id and trial_ends_at is not null for update;
  if ends is null then return new; end if;
  if tg_table_name = 'memberships' then
    -- A person who is a member already takes no second place (an upsert of the same row).
    if exists (select 1 from memberships where workspace_id = new.workspace_id and user_id = new.user_id) then return new; end if;
    joining := new.user_id;
  else
    -- Before that value only colleagues: a Member or Guest at the exact company domain of the Owner's proven address.
    if not trial_owner_has_a_value(new.workspace_id) and not (new.role in ('member', 'guest') and coalesce(new.email ~ '^[^@]+@[^@]+$', false)
        and coalesce(lower(split_part(new.email, '@', 2)) = trial_company_domain(new.workspace_id), false)) then
      raise exception using errcode = 'ZF439', message = 'invitations_after_first_value';
    end if;
    if new.email is not null and exists (
      select 1 from invitations i where i.workspace_id = new.workspace_id and i.revoked_at is null and i.accepted_at is null and i.expires_at > now()
        and coalesce(i.address_key, lower(i.email)) = coalesce(new.address_key, lower(new.email))) then
      raise exception using errcode = 'ZF436', message = 'invitation_open_for_address';
    end if;
  end if;
  if trial_people(new.workspace_id, joining) >= (trial_limit_numbers()).people then
    raise exception using errcode = 'ZF435', message = 'people_per_trial';
  end if;
  return new;
end $$;

-- A Submitter Ziffr has not yet invited or asked. Holds ids only, no name or address: it goes with its Metric, its person or its Workspace.
create table waiting_submitters (
  metric_id int not null references metrics(id) on delete cascade,
  person_id text not null references profiles(id) on delete cascade,
  workspace_id uuid not null references workspaces(id) on delete cascade,
  added_by text not null references profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  -- Set when the invitation was made: they are asked once they accept.
  invited_at timestamptz,
  primary key (metric_id, person_id)
);
create index on waiting_submitters (workspace_id);
alter table waiting_submitters enable row level security;
revoke all on table waiting_submitters from public, anon, authenticated;

insert into demo_closed_tables (table_name, reason) values
  ('waiting_submitters', 'Invitations are never made in the demo, so nobody waits for one.')
on conflict (table_name) do nothing;
select attach_demo_guard('waiting_submitters');
create trigger practice_refuses before insert or update on waiting_submitters for each row execute function practice_refuses();
