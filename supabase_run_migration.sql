-- VOIDHUB RUN — Player Progression & Cloud Sync Migration
-- Run this SQL in your Supabase SQL Editor to enable optional cross-device sync
-- for VOIDHUB RUN scores, coins, gems, unlocked cosmetics, and achievements.
-- The game works completely offline via localStorage if this migration is not yet applied.

create table if not exists public.voidhub_run_progress (
  user_id uuid primary key references auth.users (id) on delete cascade,
  best_score integer not null default 0 check (best_score >= 0),
  total_distance integer not null default 0 check (total_distance >= 0),
  coins_balance integer not null default 0 check (coins_balance >= 0),
  gems_balance integer not null default 0 check (gems_balance >= 0),
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.voidhub_run_progress enable row level security;

drop policy if exists "run_progress_select_own" on public.voidhub_run_progress;
create policy "run_progress_select_own"
  on public.voidhub_run_progress
  for select
  using (auth.uid() = user_id);

drop policy if exists "run_progress_insert_own" on public.voidhub_run_progress;
create policy "run_progress_insert_own"
  on public.voidhub_run_progress
  for insert
  with check (auth.uid() = user_id);

drop policy if exists "run_progress_update_own" on public.voidhub_run_progress;
create policy "run_progress_update_own"
  on public.voidhub_run_progress
  for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "run_progress_delete_own" on public.voidhub_run_progress;
create policy "run_progress_delete_own"
  on public.voidhub_run_progress
  for delete
  using (auth.uid() = user_id);

create index if not exists idx_voidhub_run_progress_best_score
  on public.voidhub_run_progress (best_score desc);
