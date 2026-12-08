-- QAtalyst · skema Fase 1 (website publik: recorder + salin locator)
-- Jalankan di SQL Editor Supabase, atau: supabase db push

create extension if not exists pgcrypto;

-- ============ Akun ============
create table profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  full_name text,
  role text not null default 'user' check (role in ('user', 'admin')),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- Menu navigasi (ADM-02). roles: siapa yang melihat menu ini: guest, user, admin.
create table menus (
  id uuid primary key default gen_random_uuid(),
  key text not null unique,
  label text not null,
  route text not null,
  sort int not null default 0,
  active boolean not null default true,
  roles text[] not null default '{guest,user,admin}'
);

-- Sesi rekaman tersimpan (AUT-06). data = { steps, fmt, src, ... } dari recorder.
create table sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade default auth.uid(),
  name text not null check (length(name) between 1 and 120),
  data jsonb not null check (pg_column_size(data) < 524288),  -- maks. ~512 KB per sesi, menjaga kuota Free
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on sessions (user_id, updated_at desc);

-- ============ Log (ADM-03) ============
create table audit_logs (
  id bigint generated always as identity primary key,
  table_name text not null,
  record_id text,
  action text not null,
  old_data jsonb,
  new_data jsonb,
  user_id uuid,
  at timestamptz not null default now()
);
create index on audit_logs (at desc);

create table activity_logs (
  id bigint generated always as identity primary key,
  user_id uuid default auth.uid(),
  action text not null check (action in ('login', 'logout', 'save', 'delete', 'delete_account')),
  detail jsonb not null default '{}'::jsonb check (pg_column_size(detail) < 4096),
  at timestamptz not null default now()
);
create index on activity_logs (at desc);

-- Hanya diakses service role (rate limit login, AUT-03)
create table login_attempts (
  id bigint generated always as identity primary key,
  email text not null,
  success boolean not null,
  at timestamptz not null default now()
);
create index on login_attempts (email, at desc);

-- ============ Fungsi ============
create or replace function is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and active and role = 'admin')
$$;

create or replace function is_active_user() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and active)
$$;

create or replace function handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id, email, full_name)
  values (new.id, new.email, coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name', split_part(new.email, '@', 1)));
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function handle_new_user();

-- Hanya admin yang boleh mengubah role, status, atau email; pengguna boleh mengubah namanya sendiri.
create or replace function protect_profile() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null
     and (new.role is distinct from old.role or new.active is distinct from old.active or new.email is distinct from old.email or new.id is distinct from old.id)
     and not is_admin() then
    raise exception 'Tidak diizinkan mengubah role, status, atau email';
  end if;
  if auth.uid() = old.id and new.role is distinct from old.role then
    raise exception 'Admin tidak bisa mengubah role akunnya sendiri';
  end if;
  return new;
end $$;
create trigger protect_profile before update on profiles for each row execute function protect_profile();

create or replace function touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;
create trigger touch before update on sessions for each row execute function touch_updated_at();

-- Audit perubahan data admin: akun dan menu.
create or replace function audit_trigger() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_old jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end;
  v_new jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end;
begin
  insert into audit_logs (table_name, record_id, action, old_data, new_data, user_id)
  values (tg_table_name, coalesce(v_new ->> 'id', v_old ->> 'id'), tg_op, v_old, v_new, auth.uid());
  return coalesce(new, old);
end $$;
create trigger audit after insert or update or delete on profiles for each row execute function audit_trigger();
create trigger audit after insert or update or delete on menus for each row execute function audit_trigger();

-- ============ Hak akses tabel ============
-- Project Supabase baru tidak memberi grant otomatis ke tabel buatan SQL. Baris yang boleh dilihat dibatasi RLS di bawah.
grant usage on schema public to anon, authenticated, service_role;
grant select on menus to anon;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant all on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to authenticated, service_role;
grant execute on all functions in schema public to authenticated, service_role;
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated;
alter default privileges in schema public grant all on tables to service_role;

-- ============ Row Level Security ============
alter table profiles enable row level security;
alter table menus enable row level security;
alter table sessions enable row level security;
alter table audit_logs enable row level security;
alter table activity_logs enable row level security;
alter table login_attempts enable row level security;

create policy read on profiles for select to authenticated using (id = auth.uid() or is_admin());
create policy upd on profiles for update to authenticated using (id = auth.uid() or is_admin());

create policy read on menus for select to anon, authenticated using (true);
create policy write on menus for all to authenticated using (is_admin()) with check (is_admin());

create policy own on sessions for all to authenticated
  using (user_id = auth.uid() and is_active_user()) with check (user_id = auth.uid() and is_active_user());

create policy read on audit_logs for select to authenticated using (is_admin());
create policy read on activity_logs for select to authenticated using (user_id = auth.uid() or is_admin());
create policy ins on activity_logs for insert to authenticated with check (user_id = auth.uid());

-- ============ Seed ============
insert into menus (key, label, route, sort, roles) values
  ('beranda', 'Beranda', '/', 10, '{guest,user,admin}'),
  ('recorder', 'Recorder', '/recorder', 20, '{guest,user,admin}'),
  ('tersimpan', 'Tersimpan', '/tersimpan', 30, '{user,admin}'),
  ('admin', 'Kelola akun', '/admin/accounts', 40, '{admin}');

-- Akun yang sudah ada sebelum skema ini dibuat ikut mendapat profil.
insert into profiles (id, email, full_name)
select id, email, coalesce(raw_user_meta_data ->> 'full_name', split_part(email, '@', 1)) from auth.users
on conflict (id) do nothing;
