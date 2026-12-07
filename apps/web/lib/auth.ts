import { cookies } from 'next/headers';
import type { serverClient } from '@/lib/supabase/server';

const cookieOpts = { httpOnly: true, sameSite: 'lax' as const, secure: process.env.NODE_ENV === 'production', path: '/' };

// Dipanggil setelah login berhasil (password atau Google): cek akun aktif, set awal sesi, tema, log, dan MFA.
export async function afterLogin(sb: Awaited<ReturnType<typeof serverClient>>, next: string) {
  const { data: { user } } = await sb.auth.getUser();
  const { data: profile } = await sb.from('profiles').select('active, theme').eq('id', user!.id).single();
  if (!profile?.active) {
    await sb.auth.signOut();
    return '/login?inactive=1';
  }
  const store = await cookies();
  store.set('qa_auth_at', String(Date.now()), cookieOpts);
  store.set('qa_theme', profile.theme, { ...cookieOpts, httpOnly: false });
  await sb.from('activity_logs').insert({ action: 'login' });
  const { data: aal } = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
  if (aal?.nextLevel === 'aal2' && aal.currentLevel !== 'aal2') return '/mfa';
  return next.startsWith('/') && !next.startsWith('//') ? next : '/dashboard';
}

