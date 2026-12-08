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
        {menus.loading ? <p className="note" style={{ padding: 16 }} role="status">Memuat menu…</p> : <>
          <div className="mhead" aria-hidden="true"><span>Route</span><span>Label</span><span>Urutan</span><span>Aktif</span><span>Terlihat oleh</span><span /></div>
          {(menus.data ?? []).map((m) => (
            <form key={m.id} className="mrow" onSubmit={(e) => save(e, m)}>
              <code className="mroute">{m.route}</code>
              <label className="mf"><span className="ml">Label</span><input name="label" defaultValue={m.label} aria-label={`Label ${m.route}`} maxLength={40} /></label>
              <label className="mf"><span className="ml">Urutan</span><input name="sort" type="number" defaultValue={m.sort} aria-label={`Urutan ${m.route}`} /></label>
              <label className="chk"><input name="active" type="checkbox" defaultChecked={m.active} aria-label={`Aktifkan ${m.route}`} /><span className="ml">Aktif</span></label>
              <fieldset className="mroles"><legend className="ml">Terlihat oleh</legend>
                {ROLES.map(([r, l]) => <label key={r} className="chk"><input type="checkbox" name={`r-${r}`} defaultChecked={m.roles.includes(r)} />{l}</label>)}
              </fieldset>
              <button className="btn soft sm">Simpan</button>
            </form>
          ))}
        </>}
      </div>
    </>
  );
}
