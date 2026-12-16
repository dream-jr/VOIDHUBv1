-- ============================================================================
-- VOIDHUB — Achievement, XP, Streak, Comments & Admin SQL Migration
-- Safe to run on an existing VOIDHUB Supabase database (idempotent).
-- Preserves all existing tables, triggers, functions, and RLS policies.
-- ============================================================================

create schema if not exists private;

-- ----------------------------------------------------------------------------
-- 1. Extend existing profiles & notifications safely
-- ----------------------------------------------------------------------------

alter table public.profiles
  add column if not exists role text not null default 'user';

alter table public.profiles
  add column if not exists showcase_achievement_ids text[] not null default '{}'::text[];

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'profiles_role_check'
      and conrelid = 'public.profiles'::regclass
  ) then
    alter table public.profiles
      add constraint profiles_role_check check (role in ('user', 'admin'));
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'profiles_showcase_max_5'
      and conrelid = 'public.profiles'::regclass
  ) then
    alter table public.profiles
      add constraint profiles_showcase_max_5
      check (coalesce(array_length(showcase_achievement_ids, 1), 0) <= 5);
  end if;
end $$;

-- Prevent users from promoting themselves to admin via profile updates
create or replace function private.protect_profile_role()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
begin
  if tg_op = 'INSERT' then
    -- Only SQL Editor / postgres / service_role may insert an admin row
    if auth.uid() is not null and new.role is distinct from 'user' then
      new.role := 'user';
    end if;
    return new;
  end if;

  if tg_op = 'UPDATE' and new.role is distinct from old.role then
    if auth.uid() is not null then
      raise exception 'Profile role cannot be modified from client requests.';
    end if;
  end if;

  return new;
end;
$fn$;

drop trigger if exists trg_protect_profile_role on public.profiles;
create trigger trg_protect_profile_role
before insert or update on public.profiles
for each row execute function private.protect_profile_role();

create or replace function private.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $fn$
  select exists (
    select 1
    from public.profiles p
    where p.id = auth.uid()
      and p.role = 'admin'
  );
$fn$;

revoke all on function private.is_admin() from public;
grant execute on function private.is_admin() to authenticated;

-- Extend notifications types & add dedupe_key to block duplicate notifications
alter table public.notifications
  add column if not exists dedupe_key text;

do $$
declare
  v_conname text;
begin
  for v_conname in
    select conname
    from pg_constraint
    where conrelid = 'public.notifications'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%type%'
  loop
    execute format('alter table public.notifications drop constraint if exists %I', v_conname);
  end loop;

  alter table public.notifications
    add constraint notifications_type_check
    check (
      type in (
        'script_shared',
        'script_forked',
        'system',
        'achievement_unlocked',
        'level_up',
        'title_unlocked',
        'script_comment'
      )
    );
end $$;

create unique index if not exists notifications_user_dedupe_uidx
  on public.notifications (user_id, dedupe_key)
  where dedupe_key is not null;

-- ----------------------------------------------------------------------------
-- 2. Script Comments (for Community engagement & achievements)
-- ----------------------------------------------------------------------------

create table if not exists public.script_comments (
  id uuid primary key default gen_random_uuid(),
  script_id text not null references public.scripts(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  author_name text not null default 'VOIDHUB Scripter',
  body text not null check (char_length(btrim(body)) between 1 and 800),
  created_at timestamptz not null default now()
);

create index if not exists script_comments_script_created_idx
  on public.script_comments (script_id, created_at desc);

create index if not exists script_comments_user_idx
  on public.script_comments (user_id, created_at desc);

alter table public.script_comments enable row level security;

drop policy if exists script_comments_select_accessible on public.script_comments;
create policy script_comments_select_accessible
  on public.script_comments for select
  using (
    exists (
      select 1
      from public.scripts s
      where s.id = script_comments.script_id
        and (
          (s.is_public = true and s.is_vault = false)
          or s.user_id = auth.uid()
          or exists (
            select 1
            from public.script_shares sh
            where sh.script_id = s.id
              and sh.share_type = 'direct_user'
              and sh.shared_with_user_id = auth.uid()
              and sh.is_active = true
              and (sh.expires_at is null or sh.expires_at > now())
          )
        )
    )
  );

drop policy if exists script_comments_insert_own on public.script_comments;
create policy script_comments_insert_own
  on public.script_comments for insert
  to authenticated
  with check (
    auth.uid() = user_id
    and exists (
      select 1
      from public.scripts s
      where s.id = script_comments.script_id
        and s.is_vault = false
        and (
          s.is_public = true
          or s.user_id = auth.uid()
          or exists (
            select 1
            from public.script_shares sh
            where sh.script_id = s.id
              and sh.share_type = 'direct_user'
              and sh.shared_with_user_id = auth.uid()
              and sh.is_active = true
              and (sh.expires_at is null or sh.expires_at > now())
          )
        )
    )
  );

drop policy if exists script_comments_delete_own_or_owner on public.script_comments;
create policy script_comments_delete_own_or_owner
  on public.script_comments for delete
  to authenticated
  using (
    auth.uid() = user_id
    or exists (
      select 1
      from public.scripts s
      where s.id = script_comments.script_id
        and s.user_id = auth.uid()
    )
  );

grant select on public.script_comments to anon, authenticated;
grant insert, delete on public.script_comments to authenticated;

-- ----------------------------------------------------------------------------
-- 3. Progression, Achievements, XP Ledger & Streaks Tables
-- ----------------------------------------------------------------------------

create table if not exists public.user_xp (
  user_id uuid primary key references auth.users(id) on delete cascade,
  total_xp integer not null default 0 check (total_xp >= 0),
  level integer not null default 1 check (level >= 1),
  level_title text not null default 'Beginner',
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create index if not exists user_xp_level_idx on public.user_xp (level desc, total_xp desc);

alter table public.user_xp enable row level security;

drop policy if exists user_xp_select_own on public.user_xp;
create policy user_xp_select_own
  on public.user_xp for select
  to authenticated
  using (auth.uid() = user_id or private.is_admin());

-- No direct insert/update/delete policies: mutations happen strictly via SECURITY DEFINER functions
grant select on public.user_xp to authenticated;

create table if not exists public.achievements (
  id text primary key check (id ~ '^[a-z0-9_]{2,64}$'),
  name text not null check (char_length(btrim(name)) between 2 and 80),
  description text not null check (char_length(btrim(description)) between 3 and 240),
  category text not null check (category in ('Beginner', 'Creator', 'Community', 'Dedication')),
  icon text not null default 'trophy',
  xp_reward integer not null default 25 check (xp_reward >= 0 and xp_reward <= 5000),
  condition_type text not null default 'manual',
  condition_target integer not null default 1 check (condition_target >= 1),
  condition_label text not null default '',
  is_active boolean not null default true,
  sort_order integer not null default 100,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists achievements_category_sort_idx
  on public.achievements (category, sort_order, id);

alter table public.achievements enable row level security;

drop policy if exists achievements_select_active_or_admin on public.achievements;
create policy achievements_select_active_or_admin
  on public.achievements for select
  using (is_active = true or private.is_admin());

drop policy if exists achievements_admin_write on public.achievements;
create policy achievements_admin_write
  on public.achievements for all
  to authenticated
  using (private.is_admin())
  with check (private.is_admin());

grant select on public.achievements to anon, authenticated;
grant insert, update, delete on public.achievements to authenticated;

create table if not exists public.user_achievements (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  achievement_id text not null references public.achievements(id) on delete cascade,
  unlocked_at timestamptz not null default now(),
  unique (user_id, achievement_id)
);

create index if not exists user_achievements_user_idx
  on public.user_achievements (user_id, unlocked_at desc);

create index if not exists user_achievements_ach_idx
  on public.user_achievements (achievement_id);

alter table public.user_achievements enable row level security;

drop policy if exists user_achievements_select_own on public.user_achievements;
create policy user_achievements_select_own
  on public.user_achievements for select
  to authenticated
  using (auth.uid() = user_id or private.is_admin());

grant select on public.user_achievements to authenticated;

create table if not exists public.xp_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  action_type text not null,
  xp_amount integer not null check (xp_amount > 0 and xp_amount <= 5000),
  reference_key text not null,
  description text not null default '',
  created_at timestamptz not null default now(),
  unique (user_id, reference_key)
);

create index if not exists xp_transactions_user_created_idx
  on public.xp_transactions (user_id, created_at desc);

create index if not exists xp_transactions_rate_limit_idx
  on public.xp_transactions (user_id, action_type, created_at desc);

alter table public.xp_transactions enable row level security;

drop policy if exists xp_transactions_select_own on public.xp_transactions;
create policy xp_transactions_select_own
  on public.xp_transactions for select
  to authenticated
  using (auth.uid() = user_id or private.is_admin());

grant select on public.xp_transactions to authenticated;

create table if not exists public.login_streaks (
  user_id uuid primary key references auth.users(id) on delete cascade,
  current_streak integer not null default 0 check (current_streak >= 0),
  longest_streak integer not null default 0 check (longest_streak >= 0),
  last_checkin_date date,
  updated_at timestamptz not null default now()
);

alter table public.login_streaks enable row level security;

drop policy if exists login_streaks_select_own on public.login_streaks;
create policy login_streaks_select_own
  on public.login_streaks for select
  to authenticated
  using (auth.uid() = user_id or private.is_admin());

grant select on public.login_streaks to authenticated;

-- ----------------------------------------------------------------------------
-- 4. Seed Default VOIDHUB Achievements
-- ----------------------------------------------------------------------------

insert into public.achievements (
  id, name, description, category, icon, xp_reward,
  condition_type, condition_target, condition_label, is_active, sort_order
)
values
  ('first_steps', 'First Steps', 'Create your VOIDHUB developer account and enter the workspace.', 'Beginner', 'trophy', 25, 'account_created', 1, 'Create your account', true, 10),
  ('profile_complete', 'Profile Complete', 'Complete your display name, username handle, and bio.', 'Beginner', 'user-check', 50, 'profile_complete', 1, 'Complete your profile', true, 20),
  ('script_creator', 'Script Creator', 'Publish your first public Roblox Lua script to the community.', 'Beginner', 'code', 100, 'published_scripts', 1, 'Publish your first script', true, 30),
  ('rising_creator', 'Rising Creator', 'Publish 5 public Lua scripts to share with other scripters.', 'Creator', 'rocket', 150, 'published_scripts', 5, 'Publish 5 public scripts', true, 40),
  ('master_creator', 'Master Creator', 'Publish 25 public Lua scripts and build a serious script library.', 'Creator', 'crown', 500, 'published_scripts', 25, 'Publish 25 public scripts', true, 50),
  ('popular_creator', 'Popular Creator', 'Earn 100 favorites from developers across your scripts.', 'Creator', 'heart', 400, 'favorites_received', 100, 'Receive 100 favorites', true, 60),
  ('community_member', 'Community Member', 'Receive your first comment from another developer.', 'Community', 'message-circle', 50, 'comments_received', 1, 'Receive your first comment', true, 70),
  ('social_star', 'Social Star', 'Receive 50 comments from community developers.', 'Community', 'sparkles', 300, 'comments_received', 50, 'Receive 50 comments', true, 80),
  ('sharer', 'Sharer', 'Share your first script via public link or direct user share.', 'Community', 'share-2', 50, 'scripts_shared', 1, 'Share your first script', true, 90),
  ('consistent', 'Consistent', 'Check in 3 days in a row to build momentum.', 'Dedication', 'flame', 75, 'login_streak', 3, 'Reach a 3-day login streak', true, 100),
  ('dedicated', 'Dedicated', 'Maintain a 7-day daily login streak.', 'Dedication', 'zap', 150, 'login_streak', 7, 'Reach a 7-day login streak', true, 110),
  ('veteran', 'Veteran', 'Reach a 30-day login streak and prove long-term mastery.', 'Dedication', 'shield', 600, 'login_streak', 30, 'Reach a 30-day login streak', true, 120)
on conflict (id) do update
set
  name = excluded.name,
  description = excluded.description,
  category = excluded.category,
  icon = excluded.icon,
  xp_reward = excluded.xp_reward,
  condition_type = excluded.condition_type,
  condition_target = excluded.condition_target,
  condition_label = excluded.condition_label,
  sort_order = excluded.sort_order;

-- ----------------------------------------------------------------------------
-- 5. Level Curve, Title Mapping & Server-Side XP / Achievement Engine
-- ----------------------------------------------------------------------------

create or replace function private.compute_level_from_xp(p_xp integer)
returns integer
language plpgsql
immutable
set search_path = ''
as $fn$
declare
  v_xp integer := greatest(0, coalesce(p_xp, 0));
  v_lvl integer := 1;
begin
  -- Cumulative XP to reach level L: (L - 1) * (20 + 15 * L)
  -- Level 2 = 50, Level 3 = 130, Level 5 = 380, Level 10 = 1530, Level 12 = 2200, Level 100 = 150480
  while v_lvl < 500 and ((v_lvl) * (20 + 15 * (v_lvl + 1))) <= v_xp loop
    v_lvl := v_lvl + 1;
  end loop;
  return v_lvl;
end;
$fn$;

create or replace function private.level_title_for_level(p_level integer)
returns text
language plpgsql
immutable
set search_path = ''
as $fn$
begin
  if p_level >= 100 then return 'VOID LEGEND';
  elsif p_level >= 75 then return 'Legend';
  elsif p_level >= 50 then return 'Master';
  elsif p_level >= 30 then return 'Elite';
  elsif p_level >= 20 then return 'Expert';
  elsif p_level >= 10 then return 'Skilled Creator';
  elsif p_level >= 5 then return 'Explorer';
  else return 'Beginner';
  end if;
end;
$fn$;

create or replace function private.ensure_user_progression_row(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $fn$
begin
  insert into public.user_xp (user_id, total_xp, level, level_title)
  values (p_user_id, 0, 1, 'Beginner')
  on conflict (user_id) do nothing;

  insert into public.login_streaks (user_id, current_streak, longest_streak, last_checkin_date)
  values (p_user_id, 0, 0, null)
  on conflict (user_id) do nothing;
end;
$fn$;

create or replace function private.notify_once(
  p_user_id uuid,
  p_type text,
  p_title text,
  p_body text,
  p_dedupe_key text,
  p_actor_id uuid default null,
  p_script_id text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $fn$
begin
  insert into public.notifications (
    user_id, actor_id, script_id, type, title, body, is_read, dedupe_key
  )
  values (
    p_user_id, p_actor_id, p_script_id, p_type, p_title, p_body, false, p_dedupe_key
  )
  on conflict (user_id, dedupe_key) where dedupe_key is not null do nothing;
end;
$fn$;

-- Core idempotent XP grant with transaction lock, level-up & title notifications
create or replace function private.grant_xp(
  p_user_id uuid,
  p_action_type text,
  p_xp_amount integer,
  p_reference_key text,
  p_description text default '',
  p_daily_limit integer default null
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_inserted_id uuid;
  v_old_xp integer;
  v_old_level integer;
  v_old_title text;
  v_new_xp integer;
  v_new_level integer;
  v_new_title text;
  v_today_count integer;
begin
  if p_user_id is null or coalesce(p_xp_amount, 0) <= 0 then
    return false;
  end if;

  -- Transaction-safe lock per user to avoid concurrent level/XP race conditions
  perform pg_advisory_xact_lock(hashtext('voidhub_xp:' || p_user_id::text));
  perform private.ensure_user_progression_row(p_user_id);

  if p_daily_limit is not null then
    select count(*) into v_today_count
    from public.xp_transactions t
    where t.user_id = p_user_id
      and t.action_type = p_action_type
      and t.created_at >= (date_trunc('day', now() at time zone 'utc') at time zone 'utc');

    if v_today_count >= p_daily_limit then
      return false;
    end if;
  end if;

  insert into public.xp_transactions (
    user_id, action_type, xp_amount, reference_key, description
  )
  values (
    p_user_id, p_action_type, p_xp_amount, p_reference_key, coalesce(p_description, '')
  )
  on conflict (user_id, reference_key) do nothing
  returning id into v_inserted_id;

  if v_inserted_id is null then
    return false;
  end if;

  select total_xp, level, level_title
  into v_old_xp, v_old_level, v_old_title
  from public.user_xp
  where user_id = p_user_id
  for update;

  v_new_xp := v_old_xp + p_xp_amount;
  v_new_level := private.compute_level_from_xp(v_new_xp);
  v_new_title := private.level_title_for_level(v_new_level);

  update public.user_xp
  set total_xp = v_new_xp,
      level = v_new_level,
      level_title = v_new_title,
      updated_at = now()
  where user_id = p_user_id;

  if v_new_level > v_old_level then
    perform private.notify_once(
      p_user_id,
      'level_up',
      'Level Up! Reached Level ' || v_new_level,
      'You earned ' || v_new_xp || ' Total XP and reached Level ' || v_new_level || ' (' || v_new_title || ').',
      'level_up:' || v_new_level::text
    );
  end if;

  if v_new_title is distinct from v_old_title then
    perform private.notify_once(
      p_user_id,
      'title_unlocked',
      'New Rank Title: ' || v_new_title,
      'Your progression unlocked the "' || v_new_title || '" title at Level ' || v_new_level || '.',
      'title_unlocked:' || v_new_title
    );
  end if;

  return true;
end;
$fn$;

-- Evaluate and unlock all eligible achievements for a user server-side
create or replace function private.evaluate_user_achievements(p_user_id uuid)
returns text[]
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_profile_complete boolean := false;
  v_published_count integer := 0;
  v_favorites_received integer := 0;
  v_comments_received integer := 0;
  v_shares_count integer := 0;
  v_best_streak integer := 0;
  v_ach record;
  v_progress integer;
  v_unlocked_id uuid;
  v_newly_unlocked text[] := '{}'::text[];
begin
  if p_user_id is null then
    return v_newly_unlocked;
  end if;

  perform pg_advisory_xact_lock(hashtext('voidhub_ach:' || p_user_id::text));
  perform private.ensure_user_progression_row(p_user_id);

  -- Profile complete check (display name, valid username, non-empty bio)
  select (
    char_length(btrim(coalesce(p.display_name, ''))) >= 2
    and char_length(btrim(coalesce(p.username, ''))) >= 3
    and char_length(btrim(coalesce(p.bio, ''))) >= 5
  )
  into v_profile_complete
  from public.profiles p
  where p.id = p_user_id;

  -- Public non-vault scripts published
  select count(*) into v_published_count
  from public.scripts s
  where s.user_id = p_user_id
    and s.is_public = true
    and s.is_vault = false;

  -- Favorites received from OTHER users (no self-favorites)
  select count(*) into v_favorites_received
  from public.favorites f
  join public.scripts s on s.id = f.script_id
  where s.user_id = p_user_id
    and f.user_id <> p_user_id;

  -- Comments received from OTHER users (no self-comments)
  select count(*) into v_comments_received
  from public.script_comments c
  join public.scripts s on s.id = c.script_id
  where s.user_id = p_user_id
    and c.user_id <> p_user_id;

  -- Shares created or public scripts shared
  select (
    (select count(*) from public.script_shares sh where sh.owner_id = p_user_id)
    + (select count(*) from public.scripts s where s.user_id = p_user_id and s.is_public = true and s.is_vault = false)
  ) into v_shares_count;

  -- Best login streak achieved
  select greatest(coalesce(ls.current_streak, 0), coalesce(ls.longest_streak, 0))
  into v_best_streak
  from public.login_streaks ls
  where ls.user_id = p_user_id;

  for v_ach in
    select a.*
    from public.achievements a
    where a.is_active = true
      and not exists (
        select 1 from public.user_achievements ua
        where ua.user_id = p_user_id
          and ua.achievement_id = a.id
      )
    order by a.sort_order asc
  loop
    v_progress := case v_ach.condition_type
      when 'account_created' then 1
      when 'profile_complete' then case when coalesce(v_profile_complete, false) then 1 else 0 end
      when 'published_scripts' then v_published_count
      when 'favorites_received' then v_favorites_received
      when 'comments_received' then v_comments_received
      when 'scripts_shared' then v_shares_count
      when 'login_streak' then coalesce(v_best_streak, 0)
      else 0
    end;

    if v_progress >= v_ach.condition_target then
      insert into public.user_achievements (user_id, achievement_id, unlocked_at)
      values (p_user_id, v_ach.id, now())
      on conflict (user_id, achievement_id) do nothing
      returning id into v_unlocked_id;

      if v_unlocked_id is not null then
        v_newly_unlocked := array_append(v_newly_unlocked, v_ach.id);

        if v_ach.xp_reward > 0 then
          perform private.grant_xp(
            p_user_id,
            'achievement_reward',
            v_ach.xp_reward,
            'achievement:' || v_ach.id,
            'Unlocked achievement: ' || v_ach.name
          );
        end if;

        perform private.notify_once(
          p_user_id,
          'achievement_unlocked',
          'Achievement Unlocked: ' || v_ach.name || ' (+' || v_ach.xp_reward || ' XP)',
          '[' || v_ach.icon || '] ' || v_ach.description || ' · +' || v_ach.xp_reward || ' XP',
          'achievement:' || v_ach.id
        );
      end if;
    end if;
  end loop;

  return v_newly_unlocked;
end;
$fn$;

-- ----------------------------------------------------------------------------
-- 6. Automatic Server-Side Triggers (Profiles, Scripts, Favorites, Shares, Comments)
-- ----------------------------------------------------------------------------

create or replace function private.trg_on_profile_progression()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
begin
  perform private.evaluate_user_achievements(new.id);
  return new;
end;
$fn$;

drop trigger if exists trg_profile_progression on public.profiles;
create trigger trg_profile_progression
after insert or update of display_name, username, bio on public.profiles
for each row execute function private.trg_on_profile_progression();

create or replace function private.trg_on_script_progression()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_has_first_publish boolean;
begin
  if new.is_public = true and new.is_vault = false then
    select exists (
      select 1 from public.user_achievements ua
      where ua.user_id = new.user_id and ua.achievement_id = 'script_creator'
    ) into v_has_first_publish;

    -- First public script unlocks Script Creator (100 XP); subsequent distinct scripts award 25 XP (max 10/day)
    if v_has_first_publish then
      perform private.grant_xp(
        new.user_id,
        'publish_script',
        25,
        'publish_script:' || new.id,
        'Published script: ' || coalesce(new.title, 'Lua Script'),
        10
      );
    end if;

    perform private.evaluate_user_achievements(new.user_id);
  end if;
  return new;
end;
$fn$;

drop trigger if exists trg_script_progression on public.scripts;
create trigger trg_script_progression
after insert or update of is_public, is_vault on public.scripts
for each row execute function private.trg_on_script_progression();

create or replace function private.trg_on_favorite_progression()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_owner_id uuid;
begin
  select s.user_id into v_owner_id
  from public.scripts s
  where s.id = new.script_id;

  if v_owner_id is not null and v_owner_id <> new.user_id then
    -- Idempotent per (script_id, favoriter_id) forever; capped at 40/day against abuse
    perform private.grant_xp(
      v_owner_id,
      'receive_favorite',
      5,
      'receive_favorite:' || new.script_id || ':' || new.user_id::text,
      'Received a favorite on your script',
      40
    );
    perform private.evaluate_user_achievements(v_owner_id);
  end if;
  return new;
end;
$fn$;

drop trigger if exists trg_favorite_progression on public.favorites;
create trigger trg_favorite_progression
after insert on public.favorites
for each row execute function private.trg_on_favorite_progression();

create or replace function private.trg_on_share_progression()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
begin
  perform private.evaluate_user_achievements(new.owner_id);
  return new;
end;
$fn$;

drop trigger if exists trg_share_progression on public.script_shares;
create trigger trg_share_progression
after insert on public.script_shares
for each row execute function private.trg_on_share_progression();

create or replace function private.trg_on_comment_progression()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_owner_id uuid;
  v_script_title text;
  v_recent_same_commenter boolean;
begin
  select s.user_id, s.title into v_owner_id, v_script_title
  from public.scripts s
  where s.id = new.script_id;

  if v_owner_id is not null and v_owner_id <> new.user_id then
    -- Anti-spam: at most 1 comment XP award per same commenter+script every 60 minutes, max 20/day
    select exists (
      select 1
      from public.script_comments c
      where c.script_id = new.script_id
        and c.user_id = new.user_id
        and c.id <> new.id
        and c.created_at > now() - interval '60 minutes'
    ) into v_recent_same_commenter;

    if not coalesce(v_recent_same_commenter, false) then
      perform private.grant_xp(
        v_owner_id,
        'receive_comment',
        5,
        'receive_comment:' || new.id::text,
        'Received a comment on ' || coalesce(v_script_title, 'your script'),
        20
      );
    end if;

    perform private.notify_once(
      v_owner_id,
      'script_comment',
      coalesce(new.author_name, 'A developer') || ' commented on ' || coalesce(v_script_title, 'your script'),
      left(new.body, 140),
      'comment:' || new.id::text,
      new.user_id,
      new.script_id
    );

    perform private.evaluate_user_achievements(v_owner_id);
  end if;
  return new;
end;
$fn$;

drop trigger if exists trg_comment_progression on public.script_comments;
create trigger trg_comment_progression
after insert on public.script_comments
for each row execute function private.trg_on_comment_progression();

-- ----------------------------------------------------------------------------
-- 7. Client-Callable Secure RPCs (Zero Trust of Client XP Values)
-- ----------------------------------------------------------------------------

-- Records daily UTC login streak (+10 XP once per day) and evaluates all eligible achievements
create or replace function public.claim_daily_login_streak()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_uid uuid := auth.uid();
  v_today date := (now() at time zone 'utc')::date;
  v_last date;
  v_cur integer;
  v_long integer;
  v_xp_awarded boolean := false;
  v_newly_unlocked text[];
  v_xp_row record;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  perform pg_advisory_xact_lock(hashtext('voidhub_streak:' || v_uid::text));
  perform private.ensure_user_progression_row(v_uid);

  select last_checkin_date, current_streak, longest_streak
  into v_last, v_cur, v_long
  from public.login_streaks
  where user_id = v_uid
  for update;

  if v_last is null then
    v_cur := 1;
    v_long := greatest(1, coalesce(v_long, 0));
  elsif v_last = v_today then
    -- Already checked in today; preserve streak
    v_cur := greatest(1, v_cur);
    v_long := greatest(v_cur, v_long);
  elsif v_last = (v_today - 1) then
    v_cur := v_cur + 1;
    v_long := greatest(v_cur, v_long);
  else
    -- Streak missed a day, reset cleanly to 1
    v_cur := 1;
    v_long := greatest(1, v_long);
  end if;

  if v_last is distinct from v_today then
    update public.login_streaks
    set current_streak = v_cur,
        longest_streak = v_long,
        last_checkin_date = v_today,
        updated_at = now()
    where user_id = v_uid;

    v_xp_awarded := private.grant_xp(
      v_uid,
      'daily_streak',
      10,
      'daily_streak:' || to_char(v_today, 'YYYY-MM-DD'),
      'Daily login streak (' || v_cur || ' day' || case when v_cur = 1 then '' else 's' end || ')'
    );
  end if;

  v_newly_unlocked := private.evaluate_user_achievements(v_uid);

  select total_xp, level, level_title
  into v_xp_row
  from public.user_xp
  where user_id = v_uid;

  return jsonb_build_object(
    'current_streak', v_cur,
    'longest_streak', v_long,
    'last_checkin_date', v_today,
    'daily_xp_awarded', v_xp_awarded,
    'newly_unlocked', to_jsonb(coalesce(v_newly_unlocked, '{}'::text[])),
    'total_xp', coalesce(v_xp_row.total_xp, 0),
    'level', coalesce(v_xp_row.level, 1),
    'level_title', coalesce(v_xp_row.level_title, 'Beginner')
  );
end;
$fn$;

revoke all on function public.claim_daily_login_streak() from public;
grant execute on function public.claim_daily_login_streak() to authenticated;

-- Sync & verify existing workspace metrics without awarding duplicate XP
create or replace function public.sync_user_progression()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_uid uuid := auth.uid();
  v_newly_unlocked text[];
  v_xp_row record;
  v_streak_row record;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  perform private.ensure_user_progression_row(v_uid);
  v_newly_unlocked := private.evaluate_user_achievements(v_uid);

  select total_xp, level, level_title
  into v_xp_row
  from public.user_xp
  where user_id = v_uid;

  select current_streak, longest_streak, last_checkin_date
  into v_streak_row
  from public.login_streaks
  where user_id = v_uid;

  return jsonb_build_object(
    'total_xp', coalesce(v_xp_row.total_xp, 0),
    'level', coalesce(v_xp_row.level, 1),
    'level_title', coalesce(v_xp_row.level_title, 'Beginner'),
    'current_streak', coalesce(v_streak_row.current_streak, 0),
    'longest_streak', coalesce(v_streak_row.longest_streak, 0),
    'last_checkin_date', v_streak_row.last_checkin_date,
    'newly_unlocked', to_jsonb(coalesce(v_newly_unlocked, '{}'::text[]))
  );
end;
$fn$;

revoke all on function public.sync_user_progression() from public;
grant execute on function public.sync_user_progression() to authenticated;

-- Update up to 5 unlocked showcase badges on user's profile (verified server-side)
create or replace function public.set_profile_showcase_badges(p_achievement_ids text[])
returns text[]
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_uid uuid := auth.uid();
  v_filtered text[];
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  -- Keep at most 5 distinct IDs (preserving selection order) that the user has actually unlocked
  select coalesce(array_agg(id_val order by min_ord), '{}'::text[])
  into v_filtered
  from (
    select t.u_id as id_val, min(t.ord) as min_ord
    from unnest(coalesce(p_achievement_ids, '{}'::text[])) with ordinality as t(u_id, ord)
    where exists (
      select 1
      from public.user_achievements ua
      where ua.user_id = v_uid
        and ua.achievement_id = t.u_id
    )
    group by t.u_id
    order by min(t.ord)
    limit 5
  ) sub;

  update public.profiles
  set showcase_achievement_ids = v_filtered,
      updated_at = now()
  where id = v_uid;

  return v_filtered;
end;
$fn$;

revoke all on function public.set_profile_showcase_badges(text[]) from public;
grant execute on function public.set_profile_showcase_badges(text[]) to authenticated;

-- Returns live progress counts for all achievements so the UI can show X/target progress bars
create or replace function public.get_my_progression_stats()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_uid uuid := auth.uid();
  v_profile_complete integer := 0;
  v_published integer := 0;
  v_favs integer := 0;
  v_comments integer := 0;
  v_shares integer := 0;
  v_streak integer := 0;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  select case when (
    char_length(btrim(coalesce(p.display_name, ''))) >= 2
    and char_length(btrim(coalesce(p.username, ''))) >= 3
    and char_length(btrim(coalesce(p.bio, ''))) >= 5
  ) then 1 else 0 end
  into v_profile_complete
  from public.profiles p where p.id = v_uid;

  select count(*) into v_published
  from public.scripts s
  where s.user_id = v_uid and s.is_public = true and s.is_vault = false;

  select count(*) into v_favs
  from public.favorites f
  join public.scripts s on s.id = f.script_id
  where s.user_id = v_uid and f.user_id <> v_uid;

  select count(*) into v_comments
  from public.script_comments c
  join public.scripts s on s.id = c.script_id
  where s.user_id = v_uid and c.user_id <> v_uid;

  select (
    (select count(*) from public.script_shares sh where sh.owner_id = v_uid)
    + v_published
  ) into v_shares;

  select greatest(coalesce(ls.current_streak, 0), coalesce(ls.longest_streak, 0))
  into v_streak
  from public.login_streaks ls where ls.user_id = v_uid;

  return jsonb_build_object(
    'account_created', 1,
    'profile_complete', coalesce(v_profile_complete, 0),
    'published_scripts', coalesce(v_published, 0),
    'favorites_received', coalesce(v_favs, 0),
    'comments_received', coalesce(v_comments, 0),
    'scripts_shared', coalesce(v_shares, 0),
    'login_streak', coalesce(v_streak, 0)
  );
end;
$fn$;

revoke all on function public.get_my_progression_stats() from public;
grant execute on function public.get_my_progression_stats() to authenticated;

-- ----------------------------------------------------------------------------
-- 8. Admin Achievement Management RPCs (Server-Verified profiles.role = 'admin')
-- ----------------------------------------------------------------------------

create or replace function public.admin_upsert_achievement(
  p_id text,
  p_name text,
  p_description text,
  p_category text,
  p_icon text,
  p_xp_reward integer,
  p_condition_type text,
  p_condition_target integer,
  p_condition_label text,
  p_is_active boolean default true,
  p_sort_order integer default 150
)
returns public.achievements
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_row public.achievements;
begin
  if not private.is_admin() then
    raise exception 'Admin role required.';
  end if;

  insert into public.achievements (
    id, name, description, category, icon, xp_reward,
    condition_type, condition_target, condition_label, is_active, sort_order, updated_at
  )
  values (
    lower(regexp_replace(btrim(p_id), '[^a-z0-9_]+', '_', 'g')),
    btrim(p_name),
    btrim(p_description),
    p_category,
    coalesce(nullif(btrim(p_icon), ''), 'trophy'),
    greatest(0, least(5000, p_xp_reward)),
    coalesce(nullif(btrim(p_condition_type), ''), 'manual'),
    greatest(1, p_condition_target),
    btrim(p_condition_label),
    coalesce(p_is_active, true),
    coalesce(p_sort_order, 150),
    now()
  )
  on conflict (id) do update
  set
    name = excluded.name,
    description = excluded.description,
    category = excluded.category,
    icon = excluded.icon,
    xp_reward = excluded.xp_reward,
    condition_type = excluded.condition_type,
    condition_target = excluded.condition_target,
    condition_label = excluded.condition_label,
    is_active = excluded.is_active,
    sort_order = excluded.sort_order,
    updated_at = now()
  returning * into v_row;

  return v_row;
end;
$fn$;

revoke all on function public.admin_upsert_achievement(text, text, text, text, text, integer, text, integer, text, boolean, integer) from public;
grant execute on function public.admin_upsert_achievement(text, text, text, text, text, integer, text, integer, text, boolean, integer) to authenticated;

create or replace function public.admin_get_achievement_stats()
returns table (
  achievement_id text,
  name text,
  category text,
  is_active boolean,
  xp_reward integer,
  unlock_count bigint,
  total_users bigint
)
language plpgsql
security definer
set search_path = ''
as $fn$
begin
  if not private.is_admin() then
    raise exception 'Admin role required.';
  end if;

  return query
  with user_total as (
    select greatest(count(*), 1)::bigint as cnt from public.profiles
  )
  select
    a.id as achievement_id,
    a.name,
    a.category,
    a.is_active,
    a.xp_reward,
    count(ua.id)::bigint as unlock_count,
    (select cnt from user_total) as total_users
  from public.achievements a
  left join public.user_achievements ua on ua.achievement_id = a.id
  group by a.id, a.name, a.category, a.is_active, a.xp_reward, a.sort_order
  order by a.sort_order asc, a.id asc;
end;
$fn$;

revoke all on function public.admin_get_achievement_stats() from public;
grant execute on function public.admin_get_achievement_stats() to authenticated;
