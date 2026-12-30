-- ============================================================================
-- READ Online Islamic School — Academic Division & Timetable Management Schema
-- Run this entire script in the Supabase SQL Editor.
-- ============================================================================

create extension if not exists pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. Helper Function: IST Time Zone Classification
--    Zone A: 06:00 AM to 09:59 AM (covers 06:00 - 09:00 AM start slots)
--    Zone B: 10:00 AM to 05:00 PM (10:00 - 17:00 inclusive)
--    Zone C: All other evening/night hours (after 05:00 PM / before 06:00 AM)
-- ----------------------------------------------------------------------------
create or replace function public.get_ist_zone(p_time time)
returns char(1)
language sql
immutable
as $$
  select case
    when p_time >= time '06:00:00' and p_time < time '10:00:00' then 'A'
    when p_time >= time '10:00:00' and p_time <= time '17:00:00' then 'B'
    else 'C'
  end;
$$;

-- ----------------------------------------------------------------------------
-- 2. Teachers Table
-- ----------------------------------------------------------------------------
create table if not exists public.teachers (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  email text unique,
  phone text,
  specialization text default 'Quran & Islamic Studies',
  max_divisions integer not null default 6 check (max_divisions > 0 and max_divisions <= 20),
  unavailable_times time[] not null default array[]::time[],
  unavailable_ranges jsonb not null default '[]'::jsonb,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Ensure columns exist if schema.sql is re-run against an existing table
alter table public.teachers
  add column if not exists unavailable_times time[] not null default array[]::time[];
alter table public.teachers
  add column if not exists unavailable_ranges jsonb not null default '[]'::jsonb;

-- ----------------------------------------------------------------------------
-- 3. Divisions Table
--    Levels: 1 to 14
--    Code Format: [Zone][Letter][Number if parallel] e.g., CA, CB, CA2
--    Max capacity: 10 students per division
-- ----------------------------------------------------------------------------
create table if not exists public.divisions (
  id uuid primary key default gen_random_uuid(),
  level integer not null check (level >= 1 and level <= 14),
  zone char(1) not null check (zone in ('A', 'B', 'C')),
  time_slot time not null,
  code text not null,
  parallel_index integer not null default 1 check (parallel_index >= 1),
  teacher_id uuid references public.teachers(id) on delete set null,
  max_capacity integer not null default 10 check (max_capacity >= 1 and max_capacity <= 10),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  -- Deferrable so division re-indexing across time slots can swap codes in one transaction
  constraint uq_divisions_level_code unique (level, code) deferrable initially deferred
);

create index if not exists idx_divisions_level_zone_time
  on public.divisions (level, zone, time_slot, parallel_index);

create index if not exists idx_divisions_time_slot
  on public.divisions (time_slot);

-- Prevent double-booking a teacher at the exact same time slot
create unique index if not exists idx_divisions_teacher_time_unique
  on public.divisions (teacher_id, time_slot)
  where teacher_id is not null;

-- ----------------------------------------------------------------------------
-- 4. Students Table
-- ----------------------------------------------------------------------------
create table if not exists public.students (
  id uuid primary key default gen_random_uuid(),
  admission_no text,
  full_name text not null,
  level integer not null check (level >= 1 and level <= 14),
  preferred_time time not null,
  preferred_zone char(1) generated always as (
    case
      when preferred_time >= time '06:00:00' and preferred_time < time '10:00:00' then 'A'
      when preferred_time >= time '10:00:00' and preferred_time <= time '17:00:00' then 'B'
      else 'C'
    end
  ) stored,
  division_id uuid references public.divisions(id) on delete set null,
  guardian_contact text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_students_division_id
  on public.students (division_id);

create index if not exists idx_students_unassigned_level_time
  on public.students (level, preferred_time)
  where division_id is null;

-- ----------------------------------------------------------------------------
-- 5. Triggers for Timestamp, Zone Sync, Teacher Conflict, & Max 10 Capacity
-- ----------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_teachers_updated_at on public.teachers;
create trigger trg_teachers_updated_at
  before update on public.teachers
  for each row execute function public.set_updated_at();

create or replace function public.is_time_in_unavailable_ranges(p_time time, p_ranges jsonb)
returns boolean
language sql
immutable
as $$
  select exists (
    select 1
    from jsonb_array_elements(coalesce(p_ranges, '[]'::jsonb)) as r
    where jsonb_typeof(r) = 'object'
      and r ? 'from'
      and r ? 'to'
      and (r->>'from')::time <= (r->>'to')::time
      and p_time >= (r->>'from')::time
      and p_time <= (r->>'to')::time
  );
$$;

create or replace function public.check_teacher_unavailable_update()
returns trigger
language plpgsql
as $$
declare
  v_conflict_level integer;
  v_conflict_code text;
  v_conflict_slot time;
  v_range jsonb;
  v_from time;
  v_to time;
begin
  if new.unavailable_ranges is null then
    new.unavailable_ranges := '[]'::jsonb;
  end if;

  if jsonb_typeof(new.unavailable_ranges) <> 'array' then
    raise exception 'unavailable_ranges must be a JSON array.';
  end if;

  for v_range in select * from jsonb_array_elements(new.unavailable_ranges)
  loop
    if jsonb_typeof(v_range) <> 'object'
       or not (v_range ? 'from')
       or not (v_range ? 'to') then
      raise exception 'Each unavailable range must include "from" and "to" times.';
    end if;

    v_from := (v_range->>'from')::time;
    v_to := (v_range->>'to')::time;

    if v_to < v_from then
      raise exception 'Unavailable time range "to" (%) cannot be earlier than "from" (%).',
        to_char(v_to, 'HH12:MI AM'), to_char(v_from, 'HH12:MI AM');
    end if;
  end loop;

  if (new.unavailable_times is not null and array_length(new.unavailable_times, 1) > 0)
     or jsonb_array_length(new.unavailable_ranges) > 0 then
    select d.level, d.code, d.time_slot
      into v_conflict_level, v_conflict_code, v_conflict_slot
      from public.divisions d
     where d.teacher_id = new.id
       and (
         d.time_slot = any(coalesce(new.unavailable_times, array[]::time[]))
         or public.is_time_in_unavailable_ranges(d.time_slot, new.unavailable_ranges)
       )
     limit 1;

    if found then
      raise exception 'Teacher % is already assigned to Level % Division % at %. Unassign that division first.',
        new.name, v_conflict_level, v_conflict_code, to_char(v_conflict_slot, 'HH12:MI AM');
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_teachers_check_unavailable on public.teachers;
create trigger trg_teachers_check_unavailable
  before insert or update of unavailable_times, unavailable_ranges on public.teachers
  for each row execute function public.check_teacher_unavailable_update();

create or replace function public.sync_division_zone_and_check_teacher()
returns trigger
language plpgsql
as $$
declare
  v_conflict_level integer;
  v_conflict_code text;
  v_teacher_name text;
  v_is_unavailable boolean;
begin
  new.zone := public.get_ist_zone(new.time_slot);
  new.updated_at := now();

  if new.teacher_id is not null then
    select t.name,
           (
             new.time_slot = any(coalesce(t.unavailable_times, array[]::time[]))
             or public.is_time_in_unavailable_ranges(new.time_slot, t.unavailable_ranges)
           )
      into v_teacher_name, v_is_unavailable
      from public.teachers t
     where t.id = new.teacher_id;

    if v_is_unavailable then
      raise exception 'Teacher % is marked unavailable at % IST',
        coalesce(v_teacher_name, new.teacher_id::text), to_char(new.time_slot, 'HH12:MI AM');
    end if;

    select d.level, d.code
      into v_conflict_level, v_conflict_code
      from public.divisions d
     where d.teacher_id = new.teacher_id
       and d.time_slot = new.time_slot
       and d.id <> coalesce(new.id, '00000000-0000-0000-0000-000000000000'::uuid)
     limit 1;

    if found then
      raise exception 'Teacher is already booked at % for Level % Division %',
        to_char(new.time_slot, 'HH12:MI AM'), v_conflict_level, v_conflict_code;
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_divisions_sync_and_validate on public.divisions;
create trigger trg_divisions_sync_and_validate
  before insert or update on public.divisions
  for each row execute function public.sync_division_zone_and_check_teacher();

create or replace function public.enforce_student_division_rules()
returns trigger
language plpgsql
as $$
declare
  v_div_level integer;
  v_max_cap integer;
  v_current_count integer;
begin
  new.updated_at := now();

  if new.division_id is not null and (tg_op = 'INSERT' or new.division_id is distinct from old.division_id) then
    select d.level, d.max_capacity
      into v_div_level, v_max_cap
      from public.divisions d
     where d.id = new.division_id;

    if not found then
      raise exception 'Target division % does not exist', new.division_id;
    end if;

    if new.level <> v_div_level then
      raise exception 'Student Level (%) does not match Division Level (%)', new.level, v_div_level;
    end if;

    select count(*)
      into v_current_count
      from public.students s
     where s.division_id = new.division_id
       and s.id <> coalesce(new.id, '00000000-0000-0000-0000-000000000000'::uuid);

    if v_current_count >= v_max_cap then
      raise exception 'Division is at maximum capacity (% students)', v_max_cap;
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_students_validate_division on public.students;
create trigger trg_students_validate_division
  before insert or update on public.students
  for each row execute function public.enforce_student_division_rules();

-- ----------------------------------------------------------------------------
-- 6. Deterministic Division Code Recalculation RPC
--    Within a (level, zone), earliest time_slot gets 'A', next gets 'B', etc.
--    Parallel divisions at the same time_slot get suffixes '', '2', '3', ...
-- ----------------------------------------------------------------------------
create or replace function public.recalculate_division_codes(
  p_level integer default null,
  p_zone char(1) default null
)
returns void
language plpgsql
as $$
declare
  rec record;
  v_letter text;
  v_new_code text;
begin
  set constraints uq_divisions_level_code deferred;

  for rec in
    with slot_ranks as (
      select
        d.level,
        d.zone,
        d.time_slot,
        dense_rank() over (
          partition by d.level, d.zone
          order by d.time_slot asc
        ) as slot_rank
      from public.divisions d
      where (p_level is null or d.level = p_level)
        and (p_zone is null or d.zone = p_zone)
      group by d.level, d.zone, d.time_slot
    ),
    ranked_divs as (
      select
        d.id,
        d.zone,
        sr.slot_rank,
        row_number() over (
          partition by d.level, d.zone, d.time_slot
          order by d.parallel_index asc, d.created_at asc, d.id asc
        ) as p_idx
      from public.divisions d
      join slot_ranks sr
        on sr.level = d.level
       and sr.zone = d.zone
       and sr.time_slot = d.time_slot
      where (p_level is null or d.level = p_level)
        and (p_zone is null or d.zone = p_zone)
    )
    select id, zone, slot_rank, p_idx
    from ranked_divs
  loop
    v_letter := chr(64 + least(rec.slot_rank::integer, 26));
    if rec.slot_rank > 26 then
      v_letter := chr(64 + ((rec.slot_rank::integer - 1) / 26)) || chr(65 + ((rec.slot_rank::integer - 1) % 26));
    end if;

    v_new_code := rec.zone || v_letter || case when rec.p_idx > 1 then rec.p_idx::text else '' end;

    update public.divisions
       set code = v_new_code,
           parallel_index = rec.p_idx
     where id = rec.id;
  end loop;
end;
$$;

-- ----------------------------------------------------------------------------
-- 7. Reporting Views
-- ----------------------------------------------------------------------------
create or replace view public.v_division_summary as
select
  d.id,
  d.level,
  d.zone,
  d.time_slot,
  d.code,
  d.parallel_index,
  d.teacher_id,
  t.name as teacher_name,
  d.max_capacity,
  count(s.id)::integer as student_count,
  (d.max_capacity - count(s.id))::integer as remaining_seats,
  (count(s.id) = 1) as is_single_student,
  d.created_at,
  d.updated_at
from public.divisions d
left join public.teachers t on t.id = d.teacher_id
left join public.students s on s.division_id = d.id
group by d.id, t.name;

create or replace view public.v_teacher_workload as
select
  t.id as teacher_id,
  t.name,
  t.email,
  t.specialization,
  t.max_divisions,
  t.is_active,
  count(distinct d.id)::integer as total_divisions,
  count(s.id)::integer as total_students,
  count(distinct d.id) filter (where d.zone = 'A')::integer as zone_a_divisions,
  count(distinct d.id) filter (where d.zone = 'B')::integer as zone_b_divisions,
  count(distinct d.id) filter (where d.zone = 'C')::integer as zone_c_divisions,
  coalesce(
    array_agg(distinct d.time_slot order by d.time_slot) filter (where d.time_slot is not null),
    array[]::time[]
  ) as busy_time_slots,
  t.unavailable_times,
  t.unavailable_ranges
from public.teachers t
left join public.divisions d on d.teacher_id = t.id
left join public.students s on s.division_id = d.id
group by t.id;

create or replace view public.v_master_timetable as
select
  d.time_slot,
  public.get_ist_zone(d.time_slot) as zone,
  d.level,
  count(distinct d.id)::integer as active_divisions,
  count(s.id)::integer as total_students,
  array_agg(distinct d.code order by d.code) as division_codes
from public.divisions d
left join public.students s on s.division_id = d.id
group by d.time_slot, d.level
order by d.time_slot asc, d.level asc;

-- ----------------------------------------------------------------------------
-- 8. Row Level Security (Internal Admin Access)
--    NOTE: For production with Supabase Auth, replace `using (true)` with
--    `auth.role() = 'authenticated'` and restrict anon access.
-- ----------------------------------------------------------------------------
alter table public.teachers enable row level security;
alter table public.divisions enable row level security;
alter table public.students enable row level security;

drop policy if exists "Allow full internal access to teachers" on public.teachers;
create policy "Allow full internal access to teachers"
  on public.teachers for all
  using (true)
  with check (true);

drop policy if exists "Allow full internal access to divisions" on public.divisions;
create policy "Allow full internal access to divisions"
  on public.divisions for all
  using (true)
  with check (true);

drop policy if exists "Allow full internal access to students" on public.students;
create policy "Allow full internal access to students"
  on public.students for all
  using (true)
  with check (true);
