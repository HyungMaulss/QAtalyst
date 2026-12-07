'use server';
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { adminClient, serverClient } from '@/lib/supabase/server';
import { afterLogin } from '@/lib/auth';

export async function login(_: { error?: string } | null, fd: FormData): Promise<{ error?: string }> {
  const email = String(fd.get('email') ?? '').trim().toLowerCase();
  const password = String(fd.get('password') ?? '');
  if (!email || !password) return { error: 'Email dan password wajib diisi.' };
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return { error: 'Server belum dikonfigurasi (SUPABASE_SERVICE_ROLE_KEY).' };

  // AUTH-04: terkunci 15 menit setelah 5 kali gagal berturut-turut. Percobaan saat terkunci tidak dicatat.
  const admin = adminClient();
  const { data: last } = await admin.from('login_attempts').select('success, at').eq('email', email).order('at', { ascending: false }).limit(5);
  if (last?.length === 5 && last.every((a) => !a.success) && Date.now() - new Date(last[0].at).getTime() < 15 * 60_000) {
    const mins = Math.ceil((15 * 60_000 - (Date.now() - new Date(last[0].at).getTime())) / 60_000);
    return { error: `Akun terkunci karena 5 kali gagal login. Coba lagi dalam ${mins} menit.` };
  }
  const sb = await serverClient();
  const { error } = await sb.auth.signInWithPassword({ email, password });
  const ip = (await headers()).get('x-forwarded-for')?.split(',')[0]?.trim() ?? null;
  await admin.from('login_attempts').insert({ email, success: !error, ip });
  if (error) return { error: 'Email atau password salah.' };
  redirect(await afterLogin(sb, String(fd.get('next') || '/dashboard')));
}

export async function logout() {
  const sb = await serverClient();
  await sb.from('activity_logs').insert({ action: 'logout' });
  await sb.auth.signOut();
  (await cookies()).delete('qa_auth_at');
  redirect('/login');
}
