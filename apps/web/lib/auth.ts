import type { serverClient } from '@/lib/supabase/server';

export const safeNext = (n: string) => (n.startsWith('/') && !n.startsWith('//') ? n : '/recorder');

// Dipanggil setelah login berhasil (kata sandi, link verifikasi, atau Google): tolak akun nonaktif, catat log.
export async function afterLogin(sb: Awaited<ReturnType<typeof serverClient>>, next: string) {
  const { data: { user } } = await sb.auth.getUser();
  const { data: profile } = await sb.from('profiles').select('active').eq('id', user!.id).single();
  if (!profile?.active) {
    await sb.auth.signOut();
    return '/login?inactive=1';
  }
  await sb.from('activity_logs').insert({ action: 'login' });
  return safeNext(next);
}
