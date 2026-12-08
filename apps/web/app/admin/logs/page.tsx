'use client';
import { useState } from 'react';
import { supabase } from '@/lib/supabase/client';
import { download, ErrorNote, fmtDate, toast, useLoad, withLoad } from '@/components/ui';

type Tab = 'audit' | 'activity';
const csvCell = (v: unknown) => `"${String(typeof v === 'object' && v !== null ? JSON.stringify(v) : v ?? '').replace(/"/g, '""')}"`;

export default function Logs() {
  const sb = supabase();
  const [tab, setTab] = useState<Tab>('audit');
  const [f, setF] = useState({ user: '', what: '', from: '', to: '' });
  const users = useLoad<{ id: string; email: string }[]>(() => sb.from('profiles').select('id, email').order('email'), []);
  const email = (id: string | null) => (users.data ?? []).find((u) => u.id === id)?.email ?? (id ? id.slice(0, 8) : 'sistem');
  const logs = useLoad<any[]>(() => {
    let q = sb.from(tab === 'audit' ? 'audit_logs' : 'activity_logs').select('*').order('at', { ascending: false }).limit(500);
    if (f.user) q = q.eq('user_id', f.user);
    if (f.what) q = q.eq(tab === 'audit' ? 'table_name' : 'action', f.what);
    if (f.from) q = q.gte('at', new Date(f.from).toISOString());
    if (f.to) q = q.lt('at', new Date(Date.parse(f.to) + 86400_000).toISOString());
    return q;
  }, [tab, f]);
  const set = (p: Partial<typeof f>) => setF({ ...f, ...p });
  // ADM-04
  const cfg = useLoad<{ log_retention_days: number } | null>(() => sb.from('settings').select('log_retention_days').maybeSingle(), []);
  const keep = cfg.data?.log_retention_days ?? 90;
  const [days, setDays] = useState('');
  async function saveRetention(e: React.FormEvent) {
    e.preventDefault();
    const n = Number(days || keep);
    if (!Number.isInteger(n) || n < 7 || n > 3650) { toast('Isi 7 sampai 3650 hari.'); return; }
    await withLoad(async () => {
      const { error } = await sb.from('settings').update({ log_retention_days: n }).eq('id', true);
      if (error) { toast(`Gagal menyimpan: ${error.message}`); return; }
      setDays(''); cfg.reload(); toast(`Log disimpan ${n} hari.`);
    }, 'Menyimpan');
  }

  function exportCsv() {
    const rows = (logs.data ?? []).map((r) => ({ ...r, user: email(r.user_id) }));
    if (!rows.length) return;
    const cols = Object.keys(rows[0]);
    download(`qatalyst-${tab}-log.csv`, [cols.join(','), ...rows.map((r: any) => cols.map((c) => csvCell(r[c])).join(','))].join('\n'), 'text/csv');
  }

  return (
    <>
      <div className="filters">
        <div className="seg" role="tablist" aria-label="Jenis log" style={{ minWidth: 0 }}>
          <button role="tab" aria-selected={tab === 'audit'} onClick={() => { setTab('audit'); set({ what: '' }); }}>Audit</button>
          <button role="tab" aria-selected={tab === 'activity'} onClick={() => { setTab('activity'); set({ what: '' }); }}>Aktivitas</button>
        </div>
        <select aria-label="Pengguna" value={f.user} onChange={(e) => set({ user: e.target.value })}><option value="">Semua pengguna</option>{(users.data ?? []).map((u) => <option key={u.id} value={u.id}>{u.email}</option>)}</select>
        <select aria-label={tab === 'audit' ? 'Tabel' : 'Aksi'} value={f.what} onChange={(e) => set({ what: e.target.value })}>
          <option value="">{tab === 'audit' ? 'Semua tabel' : 'Semua aksi'}</option>
          {(tab === 'audit' ? ['auth.users', 'profiles', 'menus', 'settings'] : ['login', 'logout', 'save', 'delete', 'delete_account']).map((x) => <option key={x}>{x}</option>)}
        </select>
        <label className="fl">Dari<input type="date" value={f.from} onChange={(e) => set({ from: e.target.value })} /></label>
        <label className="fl">Sampai<input type="date" value={f.to} onChange={(e) => set({ to: e.target.value })} /></label>
        <button className="btn ghost sm" onClick={exportCsv} disabled={!logs.data?.length} style={{ minWidth: 0 }}>Unduh CSV</button>
      </div>
      <ErrorNote error={logs.error} retry={logs.reload} />
      <div className="table-wrap">
        {logs.loading ? <p className="note" style={{ padding: 16 }} role="status">Memuat log…</p> : !(logs.data ?? []).length ? <p className="note" style={{ padding: 16 }}>Tidak ada log untuk filter ini. Log disimpan {keep} hari.</p> : tab === 'audit' ? (
          <table className="rtable"><thead><tr><th>Waktu</th><th>Pengguna</th><th>Aksi</th><th>Tabel</th><th>Perubahan</th></tr></thead>
            <tbody>{logs.data!.map((l) => (
              <tr key={l.id}><td data-label="Waktu" className="note">{fmtDate(l.at)}</td><td data-label="Pengguna">{email(l.user_id)}</td><td data-label="Aksi">{l.action}</td><td data-label="Tabel"><span className="tag">{l.table_name}</span></td>
                <td className="wide"><details><summary style={{ cursor: 'pointer' }}>Lihat</summary><pre className="code">{JSON.stringify(diff(l.old_data, l.new_data), null, 2)}</pre></details></td></tr>
            ))}</tbody></table>
        ) : (
          <table className="rtable"><thead><tr><th>Waktu</th><th>Pengguna</th><th>Aksi</th><th>Detail</th></tr></thead>
            <tbody>{logs.data!.map((l) => <tr key={l.id}><td data-label="Waktu" className="note">{fmtDate(l.at)}</td><td data-label="Pengguna">{email(l.user_id)}</td><td data-label="Aksi">{l.action}</td><td data-label="Detail" className="mono note wide" style={{ overflowWrap: 'anywhere' }}>{JSON.stringify(l.detail)}</td></tr>)}</tbody></table>
        )}
      </div>
      <form className="retention" onSubmit={saveRetention}>
        <label htmlFor="keep">Simpan log selama</label>
        <input id="keep" type="number" inputMode="numeric" min={7} max={3650} value={days} placeholder={String(keep)} onChange={(e) => setDays(e.target.value)} disabled={!cfg.data} />
        <span>hari</span>
        <button className="btn soft sm" disabled={!cfg.data || !days || Number(days) === keep}>Simpan</button>
        <span className="note">Log lebih lama dihapus otomatis tiap malam.{cfg.error ? ' Jalankan migration 0002_settings.sql untuk mengaktifkan pengaturan ini.' : ''}</span>
      </form>
    </>
  );
}

// Hanya kolom yang berubah: { kolom: [sebelum, sesudah] }
function diff(a: any, b: any) {
  if (!a || !b) return a ?? b;
  return Object.fromEntries(Object.keys({ ...a, ...b }).filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k])).map((k) => [k, [a[k], b[k]]]));
}
