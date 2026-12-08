'use server';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { adminClient, serverClient } from '@/lib/supabase/server';
import { afterLogin, safeNext } from '@/lib/auth';

type State = { error?: string; ok?: string } | null;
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
  if (error) return { error: /confirm/i.test(error.message) ? 'Email belum diverifikasi. Buka link di email pendaftaran.' : 'Email atau kata sandi salah.' };
  redirect(await afterLogin(sb, String(fd.get('next') || '/recorder')));
}

export async function signup(_: State, fd: FormData): Promise<State> {
  const name = String(fd.get('name') ?? '').trim();
  const email = String(fd.get('email') ?? '').trim().toLowerCase();
  const password = String(fd.get('password') ?? '');
  if (!name) return { error: 'Isi nama.' };
  if (!EMAIL.test(email)) return { error: 'Format email belum benar.' };
  if (password.length < 8) return { error: 'Kata sandi minimal 8 karakter.' };
  const h = await headers();
  const origin = h.get('origin') ?? `https://${h.get('host')}`;
  const next = safeNext(String(fd.get('next') || '/recorder'));
  const sb = await serverClient();
  const { error } = await sb.auth.signUp({
    email, password,
    options: {
      data: { full_name: name },
      emailRedirectTo: `${origin}/auth/callback?next=${encodeURIComponent(next)}`,
      // AUT-04: diisi widget Turnstile bila NEXT_PUBLIC_TURNSTILE_SITE_KEY diatur dan CAPTCHA aktif di Supabase.
      captchaToken: String(fd.get('cf-turnstile-response') ?? '') || undefined,
    },
  });
  if (error) return { error: /captcha/i.test(error.message) ? 'Verifikasi CAPTCHA gagal. Coba lagi.' : /rate|limit/i.test(error.message) ? 'Terlalu banyak pendaftaran. Coba lagi nanti.' : error.message };
  // Supabase tidak memberi tahu bila email sudah terdaftar, agar daftar akun tidak bisa ditebak.
  return { ok: `Link verifikasi dikirim ke ${email}. Buka link itu untuk mengaktifkan akun.` };
}

export async function logout() {
  const sb = await serverClient();
  await sb.from('activity_logs').insert({ action: 'logout' });
  await sb.auth.signOut();
  redirect('/');
}
