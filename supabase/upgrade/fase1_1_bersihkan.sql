-- QAtalyst · upgrade dari skema lama Fase 1 (roles, projects, recordings, has_perm) ke skema sekarang.
-- Urutan: 1) file ini  2) migrations/0001_init.sql  3) migrations/0002_settings.sql  4) fase1_2_pulihkan.sql
--
-- PERHATIAN: semua data Fase 1 di schema public dihapus (project, environment, rekaman, langkah, load test,
-- job, riwayat run, log lama, role, menu). Akun login (auth.users) dan kata sandinya TIDAK dihapus.
-- Nama, status aktif, dan superadmin disimpan dulu di _fase1_akun lalu dipulihkan di langkah 4.

create table if not exists public._fase1_akun as
  select p.id, p.full_name, p.active, coalesce(r.name = 'Super Admin', false) as admin
  from public.profiles p left join public.roles r on r.id = p.role_id;

drop trigger if exists on_auth_user_created on auth.users;
drop policy if exists "screenshots read" on storage.objects;
drop policy if exists "screenshots insert" on storage.objects;

drop table if exists
  public.run_metrics, public.run_cases, public.runs, public.jobs, public.load_tests,
  public.steps, public.recordings, public.domain_allowlist, public.environments, public.projects,
  public.role_permissions, public.profiles, public.menus, public.roles,
  public.audit_logs, public.activity_logs, public.login_attempts
  cascade;

drop function if exists
  public.has_perm(text, text), public.is_active_user(), public.handle_new_user(), public.protect_profile(),
  public.audit_trigger(), public.validate_load_job(), public.quota_usage()
  cascade;
