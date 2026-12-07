-- QAtalyst · skema awal (Supabase Postgres)
-- Jalankan di SQL Editor Supabase, atau: supabase db push

create extension if not exists pgcrypto;

-- ============ RBAC ============
create table roles (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  require_mfa boolean not null default false,
  max_vus int not null default 0,
  max_duration_s int not null default 0,
  created_at timestamptz not null default now()
);

create table menus (
  id uuid primary key default gen_random_uuid(),
  key text not null unique,
  name text not null,
  icon text not null default 'dot',
  route text not null,
  parent_id uuid references menus(id) on delete set null,
  sort int not null default 0,
  active boolean not null default true
);

create table role_permissions (
  role_id uuid not null references roles(id) on delete cascade,
  menu_id uuid not null references menus(id) on delete cascade,
  can_view boolean not null default false,
  can_create boolean not null default false,
  can_edit boolean not null default false,
  can_delete boolean not null default false,
  can_execute boolean not null default false,
  can_export boolean not null default false,
  primary key (role_id, menu_id)
);

create table profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  full_name text,
  role_id uuid references roles(id),
  active boolean not null default true,
  theme text not null default 'system' check (theme in ('system', 'light', 'dark')),
  focus_mode boolean not null default false,
  created_at timestamptz not null default now()
);

-- ============ Data QA ============
create table projects (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text,
  ingest_token text not null unique default encode(gen_random_bytes(24), 'hex'),
  created_by uuid references profiles(id) default auth.uid(),
  created_at timestamptz not null default now()
);

-- Nilai rahasia TIDAK disimpan di sini: hanya nama variabelnya; nilainya di file .env lokal Agent (NFR-02).
create table environments (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references projects(id) on delete cascade,
  name text not null,
  base_url text,
  variables jsonb not null default '{}'::jsonb,   -- { "NAMA": "nilai non-rahasia" }
  secret_names text[] not null default '{}',
  unique (project_id, name)
);

create table domain_allowlist (
  id uuid primary key default gen_random_uuid(),
  domain text not null unique check (domain = lower(domain) and domain !~ '[/:\s]'),
  note text,
  created_at timestamptz not null default now()
);

create table recordings (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references projects(id) on delete cascade,
  environment_id uuid references environments(id) on delete set null,
  name text not null,
  start_url text not null,
  framework text not null default 'playwright-ts',
  created_by uuid references profiles(id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table steps (
  id uuid primary key default gen_random_uuid(),
  recording_id uuid not null references recordings(id) on delete cascade,
  idx double precision not null,
  type text not null,
  locators jsonb not null default '[]'::jsonb,
  sel int not null default 0,
  value text,
  meta jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index on steps (recording_id, idx);

create table load_tests (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references projects(id) on delete cascade,
  name text not null,
  config jsonb not null,
  created_by uuid references profiles(id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Antrian job untuk Agent: record | replay | load
create table jobs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade default auth.uid(),
  type text not null check (type in ('record', 'replay', 'load')),
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'queued' check (status in ('queued', 'running', 'stopping', 'done', 'failed', 'cancelled')),
  error text,
  run_id uuid,
  created_at timestamptz not null default now(),
  started_at timestamptz,
  finished_at timestamptz
);
create index on jobs (user_id, status);

create table runs (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references projects(id) on delete cascade,
  kind text not null check (kind in ('web', 'mobile', 'load')),
  source text not null check (source in ('agent', 'import', 'ci')),
  name text not null,
  status text not null default 'running' check (status in ('running', 'passed', 'failed', 'flaky', 'skipped', 'cancelled')),
  environment text,
  tags text[] not null default '{}',
  recording_id uuid references recordings(id) on delete set null,
  load_test_id uuid references load_tests(id) on delete set null,
  triggered_by uuid references profiles(id) default auth.uid(),
  started_at timestamptz not null default now(),
  duration_ms int,
  summary jsonb not null default '{}'::jsonb,
  log text  -- execution log (LOG-03), dipotong maks. 200 baris terakhir
);
create index on runs (project_id, started_at desc);

create table run_cases (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references runs(id) on delete cascade,
  idx int not null default 0,
  name text not null,
  status text not null,
  duration_ms int,
  error text,
  screenshot_path text,
  created_at timestamptz not null default now()
);
create index on run_cases (run_id, idx);

create table run_metrics (
  id bigint generated always as identity primary key,
  run_id uuid not null references runs(id) on delete cascade,
  t int not null,           -- detik sejak mulai
  rps real, p50 real, p90 real, p95 real, p99 real, error_rate real, vus int
);
create index on run_metrics (run_id, t);

-- ============ Log ============
create table audit_logs (
  id bigint generated always as identity primary key,
  table_name text not null,
  record_id text,
  action text not null,
  old_data jsonb,
  new_data jsonb,
  user_id uuid,
  ip text,
  at timestamptz not null default now()
);
create index on audit_logs (at desc);

create table activity_logs (
  id bigint generated always as identity primary key,
  user_id uuid default auth.uid(),
  action text not null,
  detail jsonb not null default '{}'::jsonb,
  at timestamptz not null default now()
);
create index on activity_logs (at desc);

-- Hanya diakses service role (lockout login, AUTH-04)
create table login_attempts (
  id bigint generated always as identity primary key,
  email text not null,
  success boolean not null,
  ip text,
  at timestamptz not null default now()
);
create index on login_attempts (email, at desc);

-- ============ Fungsi izin ============
create or replace function has_perm(p_menu text, p_action text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1
    from profiles p
    join roles r on r.id = p.role_id
    join role_permissions rp on rp.role_id = p.role_id
    join menus m on m.id = rp.menu_id
    where p.id = auth.uid() and p.active and m.key = p_menu and m.active
      and (not r.require_mfa or coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2')
      and case p_action
        when 'view' then rp.can_view when 'create' then rp.can_create when 'edit' then rp.can_edit
        when 'delete' then rp.can_delete when 'execute' then rp.can_execute when 'export' then rp.can_export
        else false end
  )
$$;

create or replace function is_active_user() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and active)
$$;

-- ============ Trigger ============
create or replace function handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id, email, full_name, role_id)
  values (new.id, new.email, coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name', split_part(new.email, '@', 1)),
          (select id from roles where name = 'Viewer'));
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function handle_new_user();

-- Hanya pemegang izin accounts.edit yang boleh mengubah role/status/email (pengguna lain boleh ubah tema & mode fokus sendiri).
create or replace function protect_profile() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null
     and (new.role_id is distinct from old.role_id or new.active is distinct from old.active or new.email is distinct from old.email or new.id is distinct from old.id)
     and not has_perm('accounts', 'edit') then
    raise exception 'Tidak diizinkan mengubah role, status, atau email';
  end if;
  return new;
end $$;
create trigger protect_profile before update on profiles for each row execute function protect_profile();

create or replace function audit_trigger() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  -- Token rahasia tidak ikut masuk log (NFR-02).
  v_old jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) - 'ingest_token' end;
  v_new jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) - 'ingest_token' end;
begin
  insert into audit_logs (table_name, record_id, action, old_data, new_data, user_id, ip)
  values (tg_table_name, coalesce(v_new ->> 'id', v_old ->> 'id', v_new ->> 'role_id', v_old ->> 'role_id'), tg_op, v_old, v_new, auth.uid(),
          nullif(trim(split_part(coalesce(current_setting('request.headers', true)::json ->> 'x-forwarded-for', ''), ',', 1)), ''));
  return coalesce(new, old);
end $$;

do $$
declare t text;
begin
  foreach t in array array['profiles', 'roles', 'role_permissions', 'menus', 'projects', 'environments', 'domain_allowlist', 'recordings', 'load_tests'] loop
    execute format('create trigger audit after insert or update or delete on %I for each row execute function audit_trigger()', t);
  end loop;
end $$;

-- Load test hanya ke domain allowlist dan dalam batas VU/durasi role (PERF-09, NFR-04).
create or replace function validate_load_job() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  r roles;
  total int;
  peak int;
  u text;
  host text;
begin
  if new.type <> 'load' then return new; end if;
  select ro.* into r from profiles p join roles ro on ro.id = p.role_id where p.id = new.user_id and p.active;
  if r.id is null then raise exception 'Akun tidak aktif'; end if;
  select coalesce(sum((s ->> 'duration')::int), 0), coalesce(max((s ->> 'target')::int), 0)
    into total, peak from jsonb_array_elements(coalesce(new.payload -> 'config' -> 'stages', '[]'::jsonb)) s;
  if total <= 0 or peak <= 0 then raise exception 'Stage beban belum diisi'; end if;
  if peak > r.max_vus or total > r.max_duration_s then
    raise exception 'Melebihi batas role %: maks % VU dan % detik', r.name, r.max_vus, r.max_duration_s;
  end if;
  if jsonb_array_length(coalesce(new.payload -> 'config' -> 'requests', '[]'::jsonb)) = 0 then raise exception 'Belum ada request'; end if;
  for u in select x ->> 'url' from jsonb_array_elements(new.payload -> 'config' -> 'requests') x loop
    host := lower(substring(u from '^https?://([^/:?#@]+)(?:[:/?#]|$)'));
    if host is null or not exists (select 1 from domain_allowlist d where host = d.domain or host like '%.' || d.domain) then
      raise exception 'Domain % tidak ada di allowlist', coalesce(host, u);
    end if;
  end loop;
  return new;
end $$;
create trigger validate_load_job before insert or update of payload, type on jobs for each row execute function validate_load_job();

-- Pemakaian kuota untuk admin (NFR-06, NFR-11)
create or replace function quota_usage() returns json
language plpgsql stable security definer set search_path = public as $$
begin
  if not has_perm('logs', 'view') then raise exception 'Tidak diizinkan'; end if;
  return json_build_object(
    'db_bytes', pg_database_size(current_database()),
    'storage_bytes', (select coalesce(sum((metadata ->> 'size')::bigint), 0) from storage.objects));
end $$;

-- ============ Hak akses tabel ============
-- Project Supabase baru tidak lagi memberi grant otomatis ke tabel buatan SQL. Baris yang boleh dilihat tetap dibatasi RLS di bawah.
-- anon sengaja tidak diberi akses: semua endpoint publik (ingest, cron) memakai service role.
grant usage on schema public to authenticated, service_role;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant all on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to authenticated, service_role;
grant execute on all functions in schema public to authenticated, service_role;
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated;
alter default privileges in schema public grant all on tables to service_role;

-- ============ Row Level Security ============
alter table roles enable row level security;
alter table menus enable row level security;
alter table role_permissions enable row level security;
alter table profiles enable row level security;
alter table projects enable row level security;
alter table environments enable row level security;
alter table domain_allowlist enable row level security;
alter table recordings enable row level security;
alter table steps enable row level security;
alter table load_tests enable row level security;
alter table jobs enable row level security;
alter table runs enable row level security;
alter table run_cases enable row level security;
alter table run_metrics enable row level security;
alter table audit_logs enable row level security;
alter table activity_logs enable row level security;
alter table login_attempts enable row level security;

-- Master: dibaca semua pengguna aktif (untuk menu dinamis), diubah sesuai izin.
create policy read on roles for select to authenticated using (is_active_user());
create policy write on roles for all to authenticated using (has_perm('roles', 'edit')) with check (has_perm('roles', 'edit'));
create policy read on role_permissions for select to authenticated using (is_active_user());
create policy write on role_permissions for all to authenticated using (has_perm('roles', 'edit')) with check (has_perm('roles', 'edit'));
create policy read on menus for select to authenticated using (is_active_user());
create policy write on menus for all to authenticated using (has_perm('menus', 'edit')) with check (has_perm('menus', 'edit'));
create policy read on domain_allowlist for select to authenticated using (is_active_user());
create policy write on domain_allowlist for all to authenticated using (has_perm('allowlist', 'edit')) with check (has_perm('allowlist', 'edit'));

create policy read on profiles for select to authenticated using (id = auth.uid() or has_perm('accounts', 'view'));
create policy update_own on profiles for update to authenticated using (id = auth.uid() or has_perm('accounts', 'edit'));

-- Project & environment
create policy read on projects for select to authenticated using (is_active_user());
create policy ins on projects for insert to authenticated with check (has_perm('projects', 'create'));
create policy upd on projects for update to authenticated using (has_perm('projects', 'edit'));
create policy del on projects for delete to authenticated using (has_perm('projects', 'delete'));
create policy read on environments for select to authenticated using (is_active_user());
create policy write on environments for all to authenticated using (has_perm('projects', 'edit')) with check (has_perm('projects', 'edit'));

-- Recorder
create policy read on recordings for select to authenticated using (has_perm('recorder', 'view'));
create policy ins on recordings for insert to authenticated with check (has_perm('recorder', 'create'));
create policy upd on recordings for update to authenticated using (has_perm('recorder', 'edit'));
create policy del on recordings for delete to authenticated using (has_perm('recorder', 'delete'));
create policy read on steps for select to authenticated using (has_perm('recorder', 'view'));
create policy ins on steps for insert to authenticated with check (has_perm('recorder', 'create'));
create policy upd on steps for update to authenticated using (has_perm('recorder', 'edit'));
create policy del on steps for delete to authenticated using (has_perm('recorder', 'edit'));

-- Load test
create policy read on load_tests for select to authenticated using (has_perm('loadtest', 'view'));
create policy ins on load_tests for insert to authenticated with check (has_perm('loadtest', 'create'));
create policy upd on load_tests for update to authenticated using (has_perm('loadtest', 'edit'));
create policy del on load_tests for delete to authenticated using (has_perm('loadtest', 'delete'));

-- Job: hanya milik sendiri; Agent login sebagai akun yang sama (NFR-01).
create policy own on jobs for select to authenticated using (user_id = auth.uid());
create policy ins on jobs for insert to authenticated with check (
  user_id = auth.uid() and case type when 'load' then has_perm('loadtest', 'execute') else has_perm('recorder', 'execute') end);
create policy upd on jobs for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- History
create policy read on runs for select to authenticated using (has_perm('history', 'view'));
create policy ins on runs for insert to authenticated with check (
  triggered_by = auth.uid() and (has_perm('history', 'create') or has_perm('recorder', 'execute') or has_perm('loadtest', 'execute')));
create policy upd on runs for update to authenticated using (triggered_by = auth.uid() or has_perm('history', 'edit'));
create policy del on runs for delete to authenticated using (has_perm('history', 'delete'));
create policy read on run_cases for select to authenticated using (has_perm('history', 'view'));
create policy ins on run_cases for insert to authenticated with check (exists (select 1 from runs where runs.id = run_id and runs.triggered_by = auth.uid()));
create policy read on run_metrics for select to authenticated using (has_perm('history', 'view'));
create policy ins on run_metrics for insert to authenticated with check (exists (select 1 from runs where runs.id = run_id and runs.triggered_by = auth.uid()));

-- Log
create policy read on audit_logs for select to authenticated using (has_perm('logs', 'view'));
create policy read on activity_logs for select to authenticated using (user_id = auth.uid() or has_perm('logs', 'view'));
create policy ins on activity_logs for insert to authenticated with check (user_id = auth.uid());

-- ============ Realtime ============
alter publication supabase_realtime add table steps, jobs, runs, run_metrics, run_cases;

-- ============ Storage (screenshot, retensi 14 hari) ============
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('screenshots', 'screenshots', false, 2097152, array['image/jpeg', 'image/webp', 'image/png'])
on conflict (id) do nothing;
create policy "screenshots read" on storage.objects for select to authenticated using (bucket_id = 'screenshots' and has_perm('history', 'view'));
create policy "screenshots insert" on storage.objects for insert to authenticated with check (bucket_id = 'screenshots' and is_active_user());

-- ============ Seed ============
insert into roles (name, require_mfa, max_vus, max_duration_s) values
  ('Super Admin', true, 500, 3600),
  ('QA Lead', true, 300, 3600),
  ('QA Engineer', false, 100, 900),
  ('Viewer', false, 0, 0);

insert into menus (key, name, icon, route, sort) values
  ('dashboard', 'Dashboard', 'home', '/dashboard', 10),
  ('recorder', 'Web Recorder', 'record', '/recorder', 20),
  ('loadtest', 'Load Test', 'gauge', '/load', 30),
  ('history', 'History & Report', 'history', '/history', 40),
  ('sandbox', 'Playground', 'flask', '/playground/index.html', 50),
  ('projects', 'Project & Environment', 'folder', '/projects', 60),
  ('accounts', 'Master Akun', 'users', '/admin/accounts', 70),
  ('roles', 'Master Role', 'shield', '/admin/roles', 80),
  ('menus', 'Master Menu', 'menu', '/admin/menus', 90),
  ('allowlist', 'Allowlist Domain', 'globe', '/admin/allowlist', 100),
  ('logs', 'Log', 'list', '/admin/logs', 110);

-- Matriks izin: v=view c=create e=edit d=delete x=execute p=export
with m(role, key, perms) as (values
  ('Super Admin', 'dashboard', 'v'), ('Super Admin', 'recorder', 'vcedxp'), ('Super Admin', 'loadtest', 'vcedxp'),
  ('Super Admin', 'history', 'vcedxp'), ('Super Admin', 'sandbox', 'v'), ('Super Admin', 'projects', 'vced'),
  ('Super Admin', 'accounts', 'vced'), ('Super Admin', 'roles', 'vced'), ('Super Admin', 'menus', 'vced'),
  ('Super Admin', 'allowlist', 'vced'), ('Super Admin', 'logs', 'vp'),
  ('QA Lead', 'dashboard', 'v'), ('QA Lead', 'recorder', 'vcedxp'), ('QA Lead', 'loadtest', 'vcedxp'),
  ('QA Lead', 'history', 'vcedxp'), ('QA Lead', 'sandbox', 'v'), ('QA Lead', 'projects', 'vced'), ('QA Lead', 'logs', 'vp'),
  ('QA Engineer', 'dashboard', 'v'), ('QA Engineer', 'recorder', 'vcedxp'), ('QA Engineer', 'loadtest', 'vcexp'),
  ('QA Engineer', 'history', 'vcp'), ('QA Engineer', 'sandbox', 'v'), ('QA Engineer', 'projects', 'v'),
  ('Viewer', 'dashboard', 'v'), ('Viewer', 'history', 'v'))
insert into role_permissions (role_id, menu_id, can_view, can_create, can_edit, can_delete, can_execute, can_export)
select r.id, mn.id, perms like '%v%', perms like '%c%', perms like '%e%', perms like '%d%', perms like '%x%', perms like '%p%'
from m join roles r on r.name = m.role join menus mn on mn.key = m.key;
