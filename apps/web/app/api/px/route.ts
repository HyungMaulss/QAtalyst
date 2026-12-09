import { serverClient } from '@/lib/supabase/server';
import { proxyOrigin, proxyReady, signToken } from '@/lib/pxtoken';

// Token untuk membuka situs lewat proxy recorder. Hanya akun aktif yang boleh, supaya proxy tidak jadi proxy terbuka.
export async function GET() {
  if (!proxyReady()) return Response.json({ error: 'off' }, { status: 501 });
  const sb = await serverClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return Response.json({ error: 'login' }, { status: 401 });
  const { data: p } = await sb.from('profiles').select('active').eq('id', user.id).single();
  if (!p?.active) return Response.json({ error: 'inactive' }, { status: 403 });
  return Response.json({ origin: proxyOrigin()!.origin, token: signToken(user.id) }, { headers: { 'cache-control': 'no-store' } });
}
