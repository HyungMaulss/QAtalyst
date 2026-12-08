'use server';
import { randomInt } from 'node:crypto';
import { adminClient, serverClient } from '@/lib/supabase/server';

// ADM-01. Akun hanya dibuat superadmin; kunci service role tetap di server (Vercel).
type R = { error?: string; email?: string; password?: string };
const ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
const genPass = () => Array.from({ length: 12 }, () => ABC[randomInt(ABC.length)]).join('');

async function requireAdmin() {
  const sb = await serverClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) throw new Error('Sesi berakhir. Masuk lagi.');
  const { data: p } = await sb.from('profiles').select('role, active').eq('id', user.id).single();
  if (p?.role !== 'admin' || !p.active) throw new Error('Khusus superadmin.');
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) throw new Error('Server belum dikonfigurasi (SUPABASE_SERVICE_ROLE_KEY).');
  return { sb, me: user.id, admin: adminClient() };
}
const audit = (admin: ReturnType<typeof adminClient>, me: string, action: string, id: string, data: Record<string, unknown>) =>
  admin.from('audit_logs').insert({ table_name: 'auth.users', record_id: id, action, new_data: data, user_id: me });
const msg = (e: unknown) => (e instanceof Error ? e.message : 'Terjadi kesalahan. Coba lagi.');

export async function createAccount(input: { name: string; email: string; password: string; role: string }): Promise<R> {
  try {
    const { me, admin } = await requireAdmin();
    const name = input.name.trim(), email = input.email.trim().toLowerCase(), password = input.password;
    if (!name) return { error: 'Isi nama.' };
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: 'Format email belum benar.' };
    if (password.length < 8) return { error: 'Kata sandi minimal 8 karakter.' };
    // email_confirm: akun langsung aktif tanpa email verifikasi (tidak ada email yang dikirim).
    const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name: name } });
    if (error) return { error: /already|registered|exists/i.test(error.message) ? 'Email ini sudah dipakai.' : error.message };
    const role = input.role === 'admin' ? 'admin' : 'user';
    if (role === 'admin') await admin.from('profiles').update({ role }).eq('id', data.user.id);
    await audit(admin, me, 'create', data.user.id, { email, role });
    return { email, password };
  } catch (e) { return { error: msg(e) }; }
}

export async function resetPassword(id: string): Promise<R> {
  try {
    const { me, admin } = await requireAdmin();
    const password = genPass();
    const { data, error } = await admin.auth.admin.updateUserById(id, { password });
    if (error) return { error: error.message };
    await audit(admin, me, 'reset_password', id, { email: data.user.email });
    return { email: data.user.email, password };
  } catch (e) { return { error: msg(e) }; }
}

// Nonaktif = profil active=false (RLS menolak semua akses) + diblokir di Supabase Auth agar tidak bisa masuk lagi.
export async function setActive(id: string, active: boolean): Promise<R> {
  try {
    const { sb, me, admin } = await requireAdmin();
    if (id === me) return { error: 'Tidak bisa menonaktifkan akun sendiri.' };
    const { error } = await sb.from('profiles').update({ active }).eq('id', id);
    if (error) return { error: error.message };
    const { error: e2 } = await admin.auth.admin.updateUserById(id, { ban_duration: active ? 'none' : '876000h' });
    return e2 ? { error: e2.message } : {};
  } catch (e) { return { error: msg(e) }; }
}
