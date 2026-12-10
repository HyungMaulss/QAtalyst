import { Icon } from '@/components/icons';
import Link from 'next/link';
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
  const since = p?.created_at ? new Date(p.created_at).toLocaleDateString('id-ID', { dateStyle: 'long' }) : null;
  return (
    <main className="wrap page akun-page">
      <div className="page-head"><h1><span className="h-ico" aria-hidden="true"><Icon name="user" /></span>Akun</h1></div>
      <div className="akun-grid">
      <dl className="card kv">
        <dt>Nama</dt><dd>{p?.full_name || <span className="note">Belum diisi. Minta admin mengisinya.</span>}</dd>
        <dt>Email</dt><dd className="mono">{user.email}</dd>
        <dt>Peran</dt><dd>{p?.role === 'admin' ? 'Admin' : 'Pengguna'}</dd>
        {since && <><dt>Dibuat</dt><dd className="mono">{since}</dd></>}
        <dt>Sesi tersimpan</dt><dd><Link href="/tersimpan"><span className="mono">{count ?? 0}</span> sesi</Link></dd>
        <dt>Kata sandi</dt><dd className="plain">Ganti lewat menu namamu di pojok kanan atas.</dd>
      </dl>
      <section className="zone stack" aria-labelledby="hapus">
        <h2 id="hapus">Hapus akun</h2>
        <p>Akun ini dan {count ?? 0} sesi tersimpan akan dihapus permanen. Tidak ada salinan yang bisa dikembalikan.</p>
        <DeleteForm email={user.email ?? ''} />
      </section>
      </div>
    </main>
  );
}
