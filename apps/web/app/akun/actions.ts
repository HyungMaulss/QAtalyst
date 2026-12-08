'use server';
import { redirect } from 'next/navigation';
import { adminClient, serverClient } from '@/lib/supabase/server';

// Hapus akun sendiri beserta semua sesinya (cascade dari auth.users). Tidak bisa dibatalkan.
export async function deleteAccount(_: { error?: string } | null, fd: FormData): Promise<{ error?: string }> {
  const sb = await serverClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) redirect('/login');
  if (String(fd.get('confirm') ?? '').trim().toLowerCase() !== user.email?.toLowerCase()) return { error: 'Ketik email akunmu persis untuk konfirmasi.' };
  const { data: me } = await sb.from('profiles').select('role').eq('id', user.id).single();
  const admin = adminClient();
  if (me?.role === 'admin') {
    const { count } = await admin.from('profiles').select('id', { count: 'exact', head: true }).eq('role', 'admin').eq('active', true);
    if ((count ?? 0) <= 1) return { error: 'Kamu admin terakhir. Jadikan akun lain admin dulu.' };
  }
  await sb.from('activity_logs').insert({ action: 'delete_account' });
  const { error } = await admin.auth.admin.deleteUser(user.id);
  if (error) return { error: `Gagal menghapus akun: ${error.message}` };
  await sb.auth.signOut();
  redirect('/login?deleted=1');
}
