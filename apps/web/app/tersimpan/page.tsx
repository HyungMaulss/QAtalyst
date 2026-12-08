'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase/client';
import { Bugi } from '@/components/Bugi';
import { Icon } from '@/components/icons';
import { ErrorNote, fmtDate, logActivity, toast, useLoad, withLoad } from '@/components/ui';

type Row = { id: string; name: string; data: any; created_at: string; updated_at: string };
const count = (r: Row) => (r.data?.steps ?? []).filter((s: any) => s.locators?.length).length;

export default function Tersimpan() {
  const router = useRouter();
  const sb = supabase();
  const list = useLoad<Row[]>(() => sb.from('sessions').select('id, name, data, created_at, updated_at').order('updated_at', { ascending: false }), []);
  const [edit, setEdit] = useState<string | null>(null);

  function open(r: Row) {
    withLoad(() => {
      localStorage.setItem('qat_draft', JSON.stringify({ name: r.name, src: r.data?.src === 'url' ? 'url' : 'latihan', steps: r.data?.steps ?? [], fmt: r.data?.fmt ?? 'pw', showAct: !!r.data?.showAct, recent: [], secs: 0, savedId: r.id, url: '' }));
      router.push('/recorder');
    }, 'Membuka sesi');
  }
  async function rename(r: Row, name: string) {
    setEdit(null);
    name = name.trim().slice(0, 120);
    if (!name || name === r.name) return;
    const { error } = await sb.from('sessions').update({ name }).eq('id', r.id);
    if (error) toast(`Gagal mengganti nama: ${error.message}`); else { list.setData((list.data ?? []).map((x) => (x.id === r.id ? { ...x, name } : x))); toast('Nama diganti.'); }
  }
  // Hapus langsung, dengan Urungkan yang memasukkan baris yang sama kembali.
  async function remove(r: Row) {
    const { error } = await sb.from('sessions').delete().eq('id', r.id);
    if (error) { toast(`Gagal menghapus: ${error.message}`); return; }
    list.setData((list.data ?? []).filter((x) => x.id !== r.id));
    logActivity('delete', { session: r.id });
    toast(`"${r.name}" dihapus.`, 'Urungkan', async () => {
      const { error: e } = await sb.from('sessions').insert({ id: r.id, name: r.name, data: r.data, created_at: r.created_at });
      if (e) toast(`Gagal mengembalikan: ${e.message}`); else list.reload();
    });
  }

  return (
    <main className="wrap page">
      <div className="page-head"><div><h1>Tersimpan</h1><p className="note" style={{ marginTop: 6 }}>Sesi rekaman di akunmu. Buka untuk melanjutkan di recorder.</p></div></div>
      <ErrorNote error={list.error} retry={list.reload} />
      {list.loading ? <p className="note" role="status">Memuat sesi…</p> : (list.data ?? []).length === 0 && !list.error ? (
        <div className="empty"><div className="bugi-s"><Bugi /></div><p>Belum ada sesi tersimpan. Rekam lalu tekan Simpan.</p><Link className="btn go sm" href="/recorder">Mulai merekam</Link></div>
      ) : (
        <div className="svlist">
          {(list.data ?? []).map((r) => (
            <div className="sv" key={r.id}>
              <div>
                {edit === r.id
                  ? <form onSubmit={(e) => { e.preventDefault(); rename(r, String(new FormData(e.currentTarget).get('n'))); }}><input name="n" defaultValue={r.name} maxLength={120} autoFocus aria-label="Nama sesi" onBlur={(e) => rename(r, e.target.value)} onKeyDown={(e) => e.key === 'Escape' && setEdit(null)} /></form>
                  : <h3>{r.name}</h3>}
                <small>{fmtDate(r.updated_at)}, {count(r)} locator</small>
              </div>
              <div className="row">
                <button className="btn soft sm" onClick={() => open(r)}>Buka</button>
                <button className="btn ghost sm" onClick={() => setEdit(r.id)}>Ganti nama</button>
                <button className="ibtn" onClick={() => remove(r)} aria-label={`Hapus ${r.name}`} title="Hapus"><Icon name="trash" size={16} /></button>
              </div>
            </div>
          ))}
        </div>
      )}
    </main>
  );
}
