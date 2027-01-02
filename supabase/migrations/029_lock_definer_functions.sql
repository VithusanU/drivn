-- 029: lock down SECURITY DEFINER functions that anyone could call.
--
-- Supabase's Security Advisor flagged these (Jan 2 2027 review):
--   * record_task_completion(p_user_id) and record_habit_activity(p_user_id)
--     took any user id, so anyone with the public key, even signed out,
--     could change another user's streak. They now only work for the
--     signed-in user's own id.
--   * seed_default_habits(p_user_id) could add habits to any account. The
--     app never calls it, so nobody but the database owner can now.
--   * get_admin_metrics() showed user and task counts to anyone. Only the
--     server (service role) can call it now; the admin page asks /api/admin.
--   * are_friends(a, b) answered for any two users. It now answers only
--     when the caller is one of the two (that is how the presence rule uses it).
--   * handle_new_user() and handle_new_user_streak() are trigger functions;
--     nobody needs to call them directly.
--   * Functions without a fixed search_path get one.
-- Bodies are copied from the live database (read Jan 2 2027); only the
-- guard, search_path and grants change.

create or replace function public.record_task_completion(p_user_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_streak record;
  v_today date := current_date;
  v_yesterday date := current_date - interval '1 day';
begin
  if auth.uid() is null or p_user_id is distinct from auth.uid() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  select * into v_streak from public.user_streaks where user_id = p_user_id for update;
  if not found then
    insert into public.user_streaks (user_id, current_streak, longest_streak, last_completion_date, tasks_completed_today, total_tasks_completed)
    values (p_user_id, 1, 1, v_today, 1, 1); return;
  end if;
  if v_streak.last_completion_date is null or v_streak.last_completion_date < v_today then
    if v_streak.last_completion_date = v_yesterday then
      update public.user_streaks set current_streak = v_streak.current_streak + 1,
        longest_streak = greatest(v_streak.longest_streak, v_streak.current_streak + 1),
        last_completion_date = v_today, tasks_completed_today = 1,
        total_tasks_completed = v_streak.total_tasks_completed + 1, updated_at = now()
      where user_id = p_user_id;
    else
      update public.user_streaks set current_streak = 1, last_completion_date = v_today,
        tasks_completed_today = 1, total_tasks_completed = v_streak.total_tasks_completed + 1, updated_at = now()
      where user_id = p_user_id;
    end if;
  else
    update public.user_streaks set tasks_completed_today = v_streak.tasks_completed_today + 1,
      total_tasks_completed = v_streak.total_tasks_completed + 1, updated_at = now()
    where user_id = p_user_id;
  end if;
end; $$;

create or replace function public.record_habit_activity(p_user_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_streak record;
  v_today date := current_date;
  v_yesterday date := current_date - interval '1 day';
begin
  if auth.uid() is null or p_user_id is distinct from auth.uid() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  select * into v_streak from public.user_streaks where user_id = p_user_id for update;
  if not found then
    insert into public.user_streaks (user_id, current_streak, longest_streak, last_completion_date, tasks_completed_today, total_tasks_completed)
    values (p_user_id, 1, 1, v_today, 0, 0);
    return;
  end if;
  if v_streak.last_completion_date = v_today then
    return;
  end if;
  if v_streak.last_completion_date = v_yesterday then
    update public.user_streaks set
      current_streak = v_streak.current_streak + 1,
      longest_streak = greatest(v_streak.longest_streak, v_streak.current_streak + 1),
      last_completion_date = v_today, updated_at = now()
    where user_id = p_user_id;
  else
    update public.user_streaks set
      current_streak = 1, last_completion_date = v_today, updated_at = now()
    where user_id = p_user_id;
  end if;
end; $$;

create or replace function public.are_friends(user_a uuid, user_b uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select auth.uid() is not null
    and auth.uid() in (user_a, user_b)
    and exists (
      select 1 from public.friendships
      where status = 'accepted'
        and ((requester_id = user_a and addressee_id = user_b)
          or (requester_id = user_b and addressee_id = user_a))
    );
$$;

alter function public.seed_default_habits(uuid) set search_path = public;
alter function public.handle_updated_at() set search_path = public;

-- Who may call what. Functions get EXECUTE for PUBLIC by default, and
-- Supabase also grants anon and authenticated, so take all three away first.
revoke execute on function public.record_task_completion(uuid) from public, anon, authenticated;
revoke execute on function public.record_habit_activity(uuid) from public, anon, authenticated;
revoke execute on function public.are_friends(uuid, uuid) from public, anon, authenticated;
revoke execute on function public.seed_default_habits(uuid) from public, anon, authenticated;
revoke execute on function public.get_admin_metrics() from public, anon, authenticated;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.handle_new_user_streak() from public, anon, authenticated;

grant execute on function public.record_task_completion(uuid) to authenticated, service_role;
grant execute on function public.record_habit_activity(uuid) to authenticated, service_role;
grant execute on function public.are_friends(uuid, uuid) to authenticated, service_role;
grant execute on function public.seed_default_habits(uuid) to service_role;
grant execute on function public.get_admin_metrics() to service_role;
