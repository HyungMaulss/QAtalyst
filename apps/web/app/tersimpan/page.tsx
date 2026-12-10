'use client';
import { useState } from 'react';
import { LOCATOR_FORMATS } from '@qatalyst/core';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Figure } from '@/components/Motion';
import { supabase } from '@/lib/supabase/client';
import { Icon } from '@/components/icons';
import { ErrorNote, fmtDate, logActivity, navBusy, Pending, toast, useLoad, withLoad } from '@/components/ui';

type Row = { id: string; name: string; data: any; created_at: string; updated_at: string };
const count = (r: Row) => (r.data?.steps ?? []).filter((s: any) => s.locators?.length).length;
const fmtName = (r: Row) => LOCATOR_FORMATS[r.data?.fmt ?? 'pw'] ?? r.data?.fmt;
const srcName = (r: Row) => (r.data?.src === 'url' ? 'Situs sendiri' : 'Halaman latihan');

export default function Tersimpan() {
  const router = useRouter();
  const sb = supabase();
  const list = useLoad<Row[]>(() => sb.from('sessions').select('id, name, data, created_at, updated_at').order('updated_at', { ascending: false }), []);
  const [edit, setEdit] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const all = list.data ?? [];
  const rows = q.trim() ? all.filter((r) => r.name.toLowerCase().includes(q.trim().toLowerCase())) : all;

  function open(r: Row) {
    localStorage.setItem('qat_draft', JSON.stringify({ name: r.name, src: r.data?.src === 'url' ? 'url' : 'latihan', steps: r.data?.steps ?? [], fmt: r.data?.fmt ?? 'pw', showAct: !!r.data?.showAct, recent: [], secs: 0, savedId: r.id, url: '', vp: r.data?.vp ?? r.data?.steps?.find((x: any) => x?.type === 'setViewport')?.value ?? '1366x768' }));
    navBusy(localStorage.getItem('qat_run') ? 'Menyiapkan putar ulang' : 'Membuka sesi', r.name);
    router.push('/recorder');
  }
  async function rename(r: Row, name: string) {
    setEdit(null);
    name = name.trim().slice(0, 120);
    if (!name || name === r.name) return;
    const { error } = await withLoad(() => sb.from('sessions').update({ name }).eq('id', r.id), 'Mengganti nama', `${r.name} → ${name}`);
    if (error) toast(`Gagal mengganti nama: ${error.message}`); else { list.setData((list.data ?? []).map((x) => (x.id === r.id ? { ...x, name } : x))); toast('Nama diganti.'); }
  }
  // Hapus langsung, dengan Urungkan yang memasukkan baris yang sama kembali.
  async function remove(r: Row) {
    const { error } = await withLoad(() => sb.from('sessions').delete().eq('id', r.id), 'Menghapus sesi', r.name);
    if (error) { toast(`Gagal menghapus: ${error.message}`); return; }
    list.setData((list.data ?? []).filter((x) => x.id !== r.id));
    logActivity('delete', { session: r.id });
    toast(`"${r.name}" dihapus.`, 'Urungkan', async () => {
      const { error: e } = await withLoad(() => sb.from('sessions').insert({ id: r.id, name: r.name, data: r.data, created_at: r.created_at }), 'Mengembalikan sesi', r.name);
      if (e) toast(`Gagal mengembalikan: ${e.message}`); else list.reload();
    });
  }

  return (
    <main className="wrap page sv-page">
      <div className="page-head"><h1><span className="h-ico" aria-hidden="true"><Icon name="folder" /></span>Tersimpan</h1></div>
      <ErrorNote error={list.error} retry={list.reload} />
      {list.loading ? <Pending text="Memuat sesi tersimpan…" /> : all.length === 0 && !list.error ? (
        <div className="empty card"><Figure name="drawer" className="empty-fig" label="Laci kosong: belum ada sesi tersimpan" /><p>Belum ada sesi. Rekam beberapa langkah di recorder, lalu tekan Simpan supaya muncul di sini.</p><Link className="btn go sm" href="/recorder">Buka recorder</Link></div>
      ) : all.length > 0 && (
        <>
          <div className="toolbar">
            <input className="search" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari nama sesi" aria-label="Cari nama sesi" />
            <span className="note" role="status">{q.trim() ? `${rows.length} dari ${all.length} sesi` : `${all.length} sesi`}</span>
          </div>
          {rows.length === 0 ? <p className="note">Tidak ada sesi bernama “{q.trim()}”.</p> : (
            <div className="table-wrap">
              <table className="rtable svt">
                <thead><tr><th>Sesi</th><th className="num">Langkah</th><th className="num">Locator</th><th>Format</th><th>Diubah</th><th><span className="sr-only">Aksi</span></th></tr></thead>
                <tbody>{rows.map((r) => (
                  <tr key={r.id}>
                    <td className="wide sv-main">
                      {edit === r.id
                        ? <form onSubmit={(e) => { e.preventDefault(); rename(r, String(new FormData(e.currentTarget).get('n'))); }}><input name="n" defaultValue={r.name} maxLength={120} autoFocus aria-label="Nama sesi" onBlur={(e) => rename(r, e.target.value)} onKeyDown={(e) => e.key === 'Escape' && setEdit(null)} /></form>
                        : <button className="sv-name" onClick={() => open(r)}>{r.name}</button>}
                      <small>{srcName(r)}</small>
                    </td>
                    <td data-label="Langkah" className="num mono">{(r.data?.steps ?? []).length}</td>
                    <td data-label="Locator" className="num mono">{count(r)}</td>
                    <td data-label="Format">{fmtName(r)}</td>
                    <td data-label="Diubah" className="mono">{fmtDate(r.updated_at)}</td>
                    <td className="wide"><div className="acts">
                      <button className="btn soft sm" onClick={() => open(r)}>Buka di recorder</button>
                      <button className="btn ghost sm" onClick={() => { localStorage.setItem('qat_run', '1'); open(r); }}>Jalankan</button>
                      <button className="btn ghost sm" onClick={() => setEdit(r.id)}>Ganti nama</button>
                      <button className="ibtn" onClick={() => remove(r)} aria-label={`Hapus ${r.name}`} title="Hapus"><Icon name="trash" size={16} /></button>
                    </div></td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          )}
        </>
      )}
    </main>
  );
}
