'use server';
import { headers } from 'next/headers';
import { adminClient, serverClient } from '@/lib/supabase/server';

export async function invite(_: { error?: string; ok?: string } | null, fd: FormData): Promise<{ error?: string; ok?: string }> {
  const sb = await serverClient();
  const { data: allowed } = await sb.rpc('has_perm', { p_menu: 'accounts', p_action: 'create' });
  if (!allowed) return { error: 'Tidak diizinkan mengundang akun.' };
  const email = String(fd.get('email') ?? '').trim().toLowerCase();
  const full_name = String(fd.get('full_name') ?? '').trim();
  const role_id = String(fd.get('role_id') ?? '');
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || !role_id) return { error: 'Email dan role wajib diisi.' };
  const origin = (await headers()).get('origin') ?? '';
  const admin = adminClient();
  const { data, error } = await admin.auth.admin.inviteUserByEmail(email, { data: { full_name }, redirectTo: `${origin}/reset` });
  if (error) return { error: error.message };
  const { error: e2 } = await admin.from('profiles').update({ role_id, full_name: full_name || null }).eq('id', data.user.id);
  if (e2) return { error: e2.message };
  await sb.from('activity_logs').insert({ action: 'invite_user', detail: { email, role_id } });
  return { ok: `Undangan dikirim ke ${email}.` };
}
