-- QAtalyst · ADM-04: retensi log bisa diatur admin, default 90 hari.
-- Jalankan setelah 0001_init.sql (aman untuk database yang sudah berisi data).

-- Satu baris saja (id selalu true).
create table settings (
  id boolean primary key default true check (id),
  log_retention_days int not null default 90 check (log_retention_days between 7 and 3650)
);
insert into settings default values;

grant select, update on settings to authenticated;
grant all on settings to service_role;

alter table settings enable row level security;
create policy read on settings for select to authenticated using (is_admin());
create policy upd on settings for update to authenticated using (is_admin()) with check (is_admin());

create trigger audit after insert or update or delete on settings for each row execute function audit_trigger();
