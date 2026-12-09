-- QAtalyst · langkah terakhir upgrade dari Fase 1. Jalankan setelah 0001_init.sql dan 0002_settings.sql.
-- Membuat profil untuk akun login yang sudah ada, lalu memulihkan nama, status aktif, dan superadmin.

insert into public.profiles (id, email, full_name)
select u.id, u.email, coalesce(u.raw_user_meta_data ->> 'full_name', u.raw_user_meta_data ->> 'name', split_part(u.email, '@', 1))
from auth.users u
on conflict (id) do nothing;

update public.profiles p
set full_name = coalesce(a.full_name, p.full_name),
    active = a.active,
    role = case when a.admin then 'admin' else 'user' end
from public._fase1_akun a
where a.id = p.id;

drop table public._fase1_akun;

-- Cek hasilnya: minimal satu baris harus role = 'admin'.
select email, full_name, role, active from public.profiles order by role, email;
