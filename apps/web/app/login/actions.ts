'use server';
import { redirect } from 'next/navigation';
import { adminClient, serverClient } from '@/lib/supabase/server';
import { afterLogin } from '@/lib/auth';

type State = { error?: string } | null;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function login(_: State, fd: FormData): Promise<State> {
  const email = String(fd.get('email') ?? '').trim().toLowerCase();
  const password = String(fd.get('password') ?? '');
  if (!EMAIL.test(email) || !password) return { error: 'Isi email dan kata sandi.' };
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return { error: 'Server belum dikonfigurasi (SUPABASE_SERVICE_ROLE_KEY).' };

  // AUT-03: terkunci 15 menit setelah 5 kali gagal berturut-turut. Percobaan saat terkunci tidak dicatat.
  const admin = adminClient();
  const { data: last } = await admin.from('login_attempts').select('success, at').eq('email', email).order('at', { ascending: false }).limit(5);
  const since = last?.[0] ? Date.now() - new Date(last[0].at).getTime() : Infinity;
  if (last?.length === 5 && last.every((a) => !a.success) && since < 15 * 60_000) {
    return { error: `Terlalu banyak percobaan. Coba lagi dalam ${Math.ceil((15 * 60_000 - since) / 60_000)} menit.` };
  }
  const sb = await serverClient();
  const { error } = await sb.auth.signInWithPassword({ email, password });
  await admin.from('login_attempts').insert({ email, success: !error });
  if (error) return { error: /banned/i.test(error.message) ? 'Akun ini dinonaktifkan. Hubungi admin.' : 'Email atau kata sandi salah.' };
  redirect(await afterLogin(sb, String(fd.get('next') || '/recorder')));
}

export async function logout() {
  const sb = await serverClient();
  await sb.from('activity_logs').insert({ action: 'logout' });
  await sb.auth.signOut();
  redirect('/');
}
