'use client';
import { supabase } from '@/lib/supabase/client';
import { ErrorNote, toast, useLoad } from '@/components/ui';

type M = { id: string; key: string; label: string; route: string; sort: number; active: boolean; roles: string[] };
const ROLES = [['guest', 'Tamu'], ['user', 'Pengguna'], ['admin', 'Admin']];

// Route menu ditentukan kode aplikasi; admin mengatur label, urutan, status, dan siapa yang melihat.
export default function Menus() {
  const sb = supabase();
  const menus = useLoad<M[]>(() => sb.from('menus').select('*').order('sort'), []);

  async function save(e: React.FormEvent<HTMLFormElement>, m: M) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const row = { label: String(fd.get('label')).trim(), sort: Number(fd.get('sort')), active: fd.get('active') === 'on', roles: ROLES.map(([r]) => r).filter((r) => fd.get(`r-${r}`) === 'on') };
    if (!row.label) { toast('Label wajib diisi.'); return; }
    const { error } = await sb.from('menus').update(row).eq('id', m.id);
    if (error) toast(`Gagal: ${error.message}`); else { toast('Menu disimpan. Muat ulang halaman untuk melihat navigasi baru.'); menus.reload(); }
  }

  return (
    <>
      <ErrorNote error={menus.error} retry={menus.reload} />
      <div className="table-wrap">
        {menus.loading ? <p className="note" style={{ padding: 16 }} role="status">Memuat menu…</p> : (
          <table>
            <thead><tr><th>Route</th><th>Label</th><th>Urutan</th><th>Aktif</th><th>Terlihat oleh</th><th /></tr></thead>
            <tbody>{(menus.data ?? []).map((m) => (
              <tr key={m.id}>
                <td className="mono">{m.route}</td>
                <td colSpan={5} style={{ padding: 0 }}>
                  <form onSubmit={(e) => save(e, m)} style={{ display: 'grid', gridTemplateColumns: 'minmax(140px,1fr) 90px 70px minmax(220px,auto) auto', gap: 10, alignItems: 'center', padding: '8px 14px' }}>
                    <input name="label" defaultValue={m.label} aria-label={`Label ${m.route}`} maxLength={40} />
                    <input name="sort" type="number" defaultValue={m.sort} aria-label={`Urutan ${m.route}`} />
                    <input name="active" type="checkbox" defaultChecked={m.active} aria-label={`Aktifkan ${m.route}`} />
                    <span className="row">{ROLES.map(([r, l]) => <label key={r} className="chk"><input type="checkbox" name={`r-${r}`} defaultChecked={m.roles.includes(r)} />{l}</label>)}</span>
                    <button className="btn soft sm">Simpan</button>
                  </form>
                </td>
              </tr>
            ))}</tbody>
          </table>
        )}
      </div>
    </>
  );
}
