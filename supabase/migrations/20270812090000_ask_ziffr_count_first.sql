-- Ask Ziffr counts a question BEFORE the provider is called (spec 0119, "Caps, kill switch and errors"): one statement checks the
-- person's and the Workspace's daily caps and adds the question, so two questions at the same moment cannot both pass the last
-- place. The tokens are added afterwards. Called by the core with the service role only; counts, never any text.
create function ask_count_question(p_workspace uuid, p_person text, p_day date, p_provider text, p_cap_person integer, p_cap_workspace integer) returns text
language plpgsql security definer set search_path = public as $$
declare
  v_mine bigint;
  v_all bigint;
begin
  -- One question at a time per Workspace and day: the lock is released with this transaction.
  perform pg_advisory_xact_lock(hashtextextended('ask:' || p_workspace::text || ':' || p_day::text, 0));
  select coalesce(sum(questions) filter (where person_id = p_person), 0), coalesce(sum(questions), 0) into v_mine, v_all
    from ask_usage_days where workspace_id = p_workspace and day = p_day;
  if v_mine >= p_cap_person then return 'person'; end if;
  if v_all >= p_cap_workspace then return 'workspace'; end if;
  insert into ask_usage_days (workspace_id, person_id, day, provider, questions) values (p_workspace, p_person, p_day, p_provider, 1)
    on conflict (workspace_id, person_id, day, provider) do update set questions = ask_usage_days.questions + 1;
  return 'ok';
end $$;
revoke all on function ask_count_question(uuid, text, date, text, integer, integer) from public, anon, authenticated;
grant execute on function ask_count_question(uuid, text, date, text, integer, integer) to service_role;

-- Adds the tokens (and a refusal, where there was one) of a question to its day, in one statement: no count is lost to a second question.
create function ask_add_tokens(p_workspace uuid, p_person text, p_day date, p_provider text, p_input bigint, p_output bigint, p_refusals integer) returns void
language sql security definer set search_path = public as $$
  insert into ask_usage_days (workspace_id, person_id, day, provider, questions, refusals, input_tokens, output_tokens)
    values (p_workspace, p_person, p_day, p_provider, 0, greatest(p_refusals, 0), greatest(p_input, 0), greatest(p_output, 0))
    on conflict (workspace_id, person_id, day, provider) do update set
      refusals = ask_usage_days.refusals + greatest(p_refusals, 0),
      input_tokens = ask_usage_days.input_tokens + greatest(p_input, 0),
      output_tokens = ask_usage_days.output_tokens + greatest(p_output, 0);
$$;
revoke all on function ask_add_tokens(uuid, text, date, text, bigint, bigint, integer) from public, anon, authenticated;
grant execute on function ask_add_tokens(uuid, text, date, text, bigint, bigint, integer) to service_role;
