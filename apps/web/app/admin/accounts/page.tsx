'use client';
import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase/client';
import { ErrorNote, fmtDate, toast, useLoad } from '@/components/ui';

type P = { id: string; email: string; full_name: string | null; role: string; active: boolean; created_at: string };

export default function Accounts() {
  const sb = supabase();
  const [q, setQ] = useState('');
  const [me, setMe] = useState('');
  useEffect(() => { sb.auth.getUser().then(({ data }) => setMe(data.user?.id ?? '')); }, [sb]);
  const term = q.trim().replace(/[,()%]/g, '');
  const users = useLoad<P[]>(() => {
    let x = sb.from('profiles').select('*').order('created_at', { ascending: false }).limit(200);
    if (term) x = x.or(`email.ilike.%${term}%,full_name.ilike.%${term}%`);
    return x;
  }, [term]);

  async function update(u: P, patch: Partial<P>, msg: string, undo?: Partial<P>) {
    const { error } = await sb.from('profiles').update(patch).eq('id', u.id);
    if (error) { toast(`Gagal: ${error.message}`); return; }
    users.reload();
    if (undo) toast(msg, 'Urungkan', () => update(u, undo, 'Dikembalikan.')); else toast(msg);
  }

  return (
    <>
      <div className="filters">
        <input type="search" placeholder="Cari email atau nama" aria-label="Cari akun" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <ErrorNote error={users.error} retry={users.reload} />
      <div className="table-wrap">
        {users.loading ? <p className="note" style={{ padding: 16 }} role="status">Memuat akun…</p> : !(users.data ?? []).length ? <p className="note" style={{ padding: 16 }}>Tidak ada akun yang cocok.</p> : (
          <table>
            <thead><tr><th>Email</th><th>Nama</th><th>Peran</th><th>Status</th><th>Terdaftar</th></tr></thead>
            <tbody>{users.data!.map((u) => {
              const self = u.id === me;
              return (
                <tr key={u.id}>
                  <td className="mono" style={{ overflowWrap: 'anywhere' }}>{u.email}{self && <span className="tag" style={{ marginLeft: 6 }}>Kamu</span>}</td>
                  <td>{u.full_name ?? '–'}</td>
                  <td><select aria-label={`Peran ${u.email}`} value={u.role} disabled={self} style={{ width: 'auto' }}
                    onChange={(e) => update(u, { role: e.target.value }, `Peran ${u.email} diganti.`, { role: u.role })}>
                    <option value="user">Pengguna</option><option value="admin">Admin</option></select></td>
                  <td>{self ? 'Aktif' : <button className="btn ghost sm" onClick={() => update(u, { active: !u.active }, u.active ? `${u.email} dinonaktifkan.` : `${u.email} diaktifkan.`, { active: u.active })}>{u.active ? 'Nonaktifkan' : 'Aktifkan'}</button>}
                    {!u.active && <span className="tag" style={{ marginLeft: 8 }}>Nonaktif</span>}</td>
                  <td className="note">{fmtDate(u.created_at)}</td>
                </tr>
              );
            })}</tbody>
          </table>
        )}
      </div>
    </>
  );
}
