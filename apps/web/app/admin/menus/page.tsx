'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase/client';
import { ErrorNote, Pending, toast, useLoad, withLoad } from '@/components/ui';

type M = { id: string; key: string; label: string; route: string; sort: number; active: boolean; roles: string[] };
const ROLES = [['guest', 'Tamu'], ['user', 'Pengguna'], ['admin', 'Admin']];

// Route menu ditentukan kode aplikasi; admin mengatur label, urutan, status, dan siapa yang melihat.
export default function Menus() {
  const sb = supabase();
  const router = useRouter();
  const menus = useLoad<M[]>(() => sb.from('menus').select('*').order('sort'), []);
  const [dirty, setDirty] = useState<Record<string, boolean>>({});

  async function save(e: React.FormEvent<HTMLFormElement>, m: M) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const row = { label: String(fd.get('label')).trim(), sort: Number(fd.get('sort')), active: fd.get('active') === 'on', roles: ROLES.map(([r]) => r).filter((r) => fd.get(`r-${r}`) === 'on') };
    if (!row.label) { toast('Label wajib diisi.'); return; }
    const { error } = await withLoad(() => sb.from('menus').update(row).eq('id', m.id), 'Menyimpan menu', row.label);
    if (error) { toast(`Gagal menyimpan: ${error.message}`); return; }
    setDirty((d) => ({ ...d, [m.id]: false }));
    toast(row.roles.length ? `Menu ${row.label} disimpan.` : `Menu ${row.label} disimpan. Tidak ada peran yang dicentang, jadi menu ini tersembunyi.`);
    menus.reload();
    router.refresh();
  }

  return (
    <>
      <p className="note intro">Route ditentukan aplikasi. Di sini kamu mengatur nama menu di navigasi, urutannya, dan siapa yang bisa melihatnya. Tamu artinya pengunjung yang belum masuk.</p>
      <ErrorNote error={menus.error} retry={menus.reload} />
      <div className="table-wrap">
        {menus.loading ? <Pending pad text="Memuat menu…" /> : <>
          <div className="mhead" aria-hidden="true"><span>Route</span><span>Label</span><span>Urutan</span><span>Aktif</span><span>Terlihat oleh</span><span /></div>
          {(menus.data ?? []).map((m) => (
            <form key={m.id} className="mrow" onSubmit={(e) => save(e, m)} onChange={() => setDirty((d) => ({ ...d, [m.id]: true }))}>
              <code className="mroute">{m.route}</code>
              <label className="mf mlabel"><span className="ml">Label</span><input name="label" defaultValue={m.label} aria-label={`Label ${m.route}`} maxLength={40} required /></label>
              <label className="mf msort"><span className="ml">Urutan</span><input name="sort" type="number" defaultValue={m.sort} aria-label={`Urutan ${m.route}`} /></label>
              <label className="chk mact"><input name="active" type="checkbox" defaultChecked={m.active} aria-label={`Aktifkan ${m.route}`} /><span className="ml">Aktif</span></label>
              <fieldset className="mroles"><legend className="ml">Terlihat oleh</legend>
                {ROLES.map(([r, l]) => <label key={r} className="chk"><input type="checkbox" name={`r-${r}`} defaultChecked={m.roles.includes(r)} />{l}</label>)}
              </fieldset>
              <button className="btn soft sm" disabled={!dirty[m.id]}>Simpan</button>
            </form>
          ))}
        </>}
      </div>
    </>
  );
}
