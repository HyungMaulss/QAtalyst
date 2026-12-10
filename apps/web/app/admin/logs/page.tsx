'use client';
import { useState } from 'react';
import { supabase } from '@/lib/supabase/client';
import { download, ErrorNote, fmtDate, Pending, toast, useLoad, withLoad } from '@/components/ui';

type Tab = 'audit' | 'activity';
const ACTS: Record<string, string> = { INSERT: 'Tambah', UPDATE: 'Ubah', DELETE: 'Hapus', create: 'Buat akun', reset_password: 'Reset kata sandi', login: 'Masuk', logout: 'Keluar', save: 'Simpan sesi', delete: 'Hapus sesi', delete_account: 'Hapus akun' };
const TABLES: Record<string, string> = { 'auth.users': 'Akun login', profiles: 'Profil', menus: 'Menu', settings: 'Pengaturan' };
const short = (v: unknown) => { const t = typeof v === 'string' ? v : JSON.stringify(v) ?? 'kosong'; return t.length > 48 ? t.slice(0, 47) + '…' : t; };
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
    }, 'Menyimpan retensi log', `${n} hari`);
  }

  function exportCsv() {
    const rows = (logs.data ?? []).map((r) => ({ ...r, user: email(r.user_id) }));
    if (!rows.length) return;
    const cols = Object.keys(rows[0]);
    download(`qatalyst-${tab}-log.csv`, [cols.join(','), ...rows.map((r: any) => cols.map((c) => csvCell(r[c])).join(','))].join('\n'), 'text/csv');
  }

  const rows = logs.data ?? [];
  const filtered = Object.values(f).some(Boolean);
  return (
    <>
      <div className="toolbar">
        <div className="seg" role="tablist" aria-label="Jenis log">
          <button role="tab" aria-selected={tab === 'audit'} onClick={() => { setTab('audit'); set({ what: '' }); }}>Audit admin</button>
          <button role="tab" aria-selected={tab === 'activity'} onClick={() => { setTab('activity'); set({ what: '' }); }}>Aktivitas pengguna</button>
        </div>
        {!logs.loading && <span className="note" role="status">{rows.length === 500 ? '500 entri terbaru' : `${rows.length} entri`}</span>}
        <button className="btn ghost sm" onClick={exportCsv} disabled={!rows.length}>Unduh CSV</button>
      </div>
      <div className="lfilters">
        <label className="f">Pengguna<select value={f.user} onChange={(e) => set({ user: e.target.value })}><option value="">Semua pengguna</option>{(users.data ?? []).map((u) => <option key={u.id} value={u.id}>{u.email}</option>)}</select></label>
        <label className="f">{tab === 'audit' ? 'Data' : 'Aksi'}
          <select value={f.what} onChange={(e) => set({ what: e.target.value })}>
            <option value="">{tab === 'audit' ? 'Semua data' : 'Semua aksi'}</option>
            {(tab === 'audit' ? Object.keys(TABLES) : ['login', 'logout', 'save', 'delete', 'delete_account']).map((x) => <option key={x} value={x}>{tab === 'audit' ? TABLES[x] : ACTS[x]}</option>)}
          </select>
        </label>
        <label className="f">Dari<input type="date" value={f.from} onChange={(e) => set({ from: e.target.value })} /></label>
        <label className="f">Sampai<input type="date" value={f.to} onChange={(e) => set({ to: e.target.value })} /></label>
        {filtered && <button className="btn ghost sm" onClick={() => setF({ user: '', what: '', from: '', to: '' })}>Hapus filter</button>}
      </div>
      <ErrorNote error={logs.error} retry={logs.reload} />
      <div className="table-wrap">
        {logs.loading ? <Pending pad text="Memuat log…" /> : !rows.length ? <p className="note tnote">{filtered ? 'Tidak ada log yang cocok dengan filter ini.' : 'Belum ada log.'} Log disimpan {keep} hari.</p> : (
          <table className="rtable logt">
            <thead><tr><th>Waktu</th><th>Pengguna</th><th>Aksi</th><th>{tab === 'audit' ? 'Perubahan' : 'Detail'}</th></tr></thead>
            <tbody>{rows.map((l) => (
              <tr key={l.id}>
                <td data-label="Waktu" className="note nowrap mono">{fmtDate(l.at)}</td>
                <td data-label="Pengguna" className="mono">{email(l.user_id)}</td>
                <td data-label="Aksi"><span className="act">{ACTS[l.action] ?? l.action}</span>{tab === 'audit' && <span className="tag">{TABLES[l.table_name] ?? l.table_name}</span>}</td>
                <td className="wide">{tab === 'audit' ? <Changes l={l} /> : <KeyVals o={l.detail} />}</td>
              </tr>
            ))}</tbody>
          </table>
        )}
      </div>
      <form className="retention" onSubmit={saveRetention}>
        <label htmlFor="keep">Simpan log selama</label>
        <input id="keep" type="number" inputMode="numeric" min={7} max={3650} value={days} placeholder={String(keep)} onChange={(e) => setDays(e.target.value)} disabled={!cfg.data} />
        <span>hari</span>
        <button className="btn soft sm" disabled={!cfg.data || !days || Number(days) === keep}>Simpan</button>
        <span className="note">Log yang lebih lama dihapus otomatis setiap malam.{cfg.error ? ' Jalankan migration 0002_settings.sql untuk mengaktifkan pengaturan ini.' : ''}</span>
      </form>
    </>
  );
}

// Tiga perubahan pertama langsung terlihat; sisanya di balik details.
function Changes({ l }: { l: any }) {
  const upd = l.old_data && l.new_data;
  const ents = Object.entries(diff(l.old_data, l.new_data) ?? {}).filter(([k]) => k !== 'updated_at');
  if (!ents.length) return <span className="note">Tidak ada kolom yang berubah</span>;
  const line = ([k, v]: [string, any]) => <li key={k}><code>{k}</code> {upd ? <>{short(v[0])} <span className="note">→</span> {short(v[1])}</> : short(v)}</li>;
  return (
    <div className="chg">
      <ul>{ents.slice(0, 3).map(line)}</ul>
      {ents.length > 3 && <details><summary>{ents.length - 3} kolom lagi</summary><ul>{ents.slice(3).map(line)}</ul></details>}
    </div>
  );
}

function KeyVals({ o }: { o: any }) {
  const ents = Object.entries(o ?? {});
  return ents.length ? <span className="chg">{ents.map(([k, v]) => <span key={k}><code>{k}</code> {short(v)}</span>)}</span> : <span className="note">Tidak ada detail</span>;
}

// Hanya kolom yang berubah: { kolom: [sebelum, sesudah] }
function diff(a: any, b: any) {
  if (!a || !b) return a ?? b;
  return Object.fromEntries(Object.keys({ ...a, ...b }).filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k])).map((k) => [k, [a[k], b[k]]]));
}
