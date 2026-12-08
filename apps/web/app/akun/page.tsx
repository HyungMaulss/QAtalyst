import { redirect } from 'next/navigation';
import { serverClient } from '@/lib/supabase/server';
import { DeleteForm } from './DeleteForm';

export default async function Akun() {
  const sb = await serverClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) redirect('/login?next=/akun');
  const [{ data: p }, { count }] = await Promise.all([
    sb.from('profiles').select('full_name, role, created_at').eq('id', user.id).single(),
    sb.from('sessions').select('id', { count: 'exact', head: true }),
  ]);
  return (
    <main className="wrap page" style={{ maxWidth: 760 }}>
      <div className="page-head"><h1>Akun</h1></div>
      <div className="card stack">
        <div><small className="note">Nama</small><p style={{ fontWeight: 700 }}>{p?.full_name || '–'}</p></div>
        <div><small className="note">Email</small><p style={{ fontWeight: 700 }}>{user.email}</p></div>
        <div><small className="note">Peran</small><p style={{ fontWeight: 700 }}>{p?.role === 'admin' ? 'Admin' : 'Pengguna'}</p></div>
        <p className="note">Ganti kata sandi lewat menu di pojok kanan atas.</p>
      </div>
      <div className="card stack" style={{ marginTop: 18 }}>
        <h2 style={{ fontSize: 22, fontWeight: 800 }}>Hapus akun</h2>
        <p>Akun dan {count ?? 0} sesi tersimpan akan dihapus permanen. Tindakan ini tidak bisa dibatalkan.</p>
        <DeleteForm email={user.email ?? ''} />
      </div>
    </main>
  );
}
