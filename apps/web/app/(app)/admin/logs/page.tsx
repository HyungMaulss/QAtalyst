'use client';
import { useState } from 'react';
import Link from 'next/link';
import { supabase } from '@/lib/supabase/client';
import { useApp } from '@/components/Shell';
import { useLoad, download, fmtDate, Loading, ErrorNote } from '@/components/ui';

type Tab = 'audit' | 'activity' | 'execution';
const csvCell = (v: unknown) => `"${String(typeof v === 'object' && v !== null ? JSON.stringify(v) : v ?? '').replace(/"/g, '""')}"`;

export default function Logs() {
  const { can } = useApp();
  const sb = supabase();
  const [tab, setTab] = useState<Tab>('audit');
  const [f, setF] = useState({ user: '', module: '', from: '', to: '' });
  const users = useLoad(() => sb.from('profiles').select('id, email'), []);
  const email = (id: string) => (users.data ?? []).find((u: any) => u.id === id)?.email ?? (id ? id.slice(0, 8) : 'sistem');
  const logs = useLoad(() => {
    const table = { audit: 'audit_logs', activity: 'activity_logs', execution: 'runs' }[tab];
    const time = tab === 'execution' ? 'started_at' : 'at';
    let q = sb.from(table).select(tab === 'execution' ? 'id, name, status, triggered_by, started_at, log' : '*').order(time, { ascending: false }).limit(300);
    if (f.user) q = q.eq(tab === 'execution' ? 'triggered_by' : 'user_id', f.user);
    if (f.module) q = tab === 'audit' ? q.eq('table_name', f.module) : tab === 'activity' ? q.ilike('action', `%${f.module}%`) : q.ilike('name', `%${f.module}%`);
    if (f.from) q = q.gte(time, new Date(f.from).toISOString());
    if (f.to) q = q.lt(time, new Date(Date.parse(f.to) + 86400_000).toISOString());
    if (tab === 'execution') q = q.not('log', 'is', null);
    return q;
  }, [tab, f]);

  function exportCsv() {
    const rows = logs.data ?? [];
    if (!rows.length) return;
    const cols = Object.keys(rows[0]);
    download(`qatalyst-${tab}-log.csv`, [cols.join(','), ...rows.map((r: any) => cols.map((c) => csvCell(r[c])).join(','))].join('\n'), 'text/csv');
  }
  const set = (patch: Partial<typeof f>) => setF({ ...f, ...patch });

  return (
    <main className="page">
      <div className="page-head"><div><h1>Log</h1><p className="muted">Audit, aktivitas, dan eksekusi disimpan terpisah. Retensi 90 hari.</p></div>
        {can('logs', 'export') && <button onClick={exportCsv} disabled={!logs.data?.length}>Export CSV</button>}</div>
      <div className="tabs" role="tablist">
        {([['audit', 'Audit'], ['activity', 'Aktivitas'], ['execution', 'Eksekusi']] as const).map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>{l}</button>)}
      </div>
      <div className="row">
        <select aria-label="Pengguna" value={f.user} onChange={(e) => set({ user: e.target.value })} style={{ width: 'auto' }}><option value="">Semua pengguna</option>{(users.data ?? []).map((u: any) => <option key={u.id} value={u.id}>{u.email}</option>)}</select>
        {tab === 'audit'
          ? <select aria-label="Modul" value={f.module} onChange={(e) => set({ module: e.target.value })} style={{ width: 'auto' }}><option value="">Semua modul</option>{['profiles', 'roles', 'role_permissions', 'menus', 'projects', 'environments', 'domain_allowlist', 'recordings', 'load_tests'].map((t) => <option key={t}>{t}</option>)}</select>
          : <input aria-label={tab === 'activity' ? 'Aksi' : 'Nama run'} placeholder={tab === 'activity' ? 'Aksi (login, export…)' : 'Nama run'} value={f.module} onChange={(e) => set({ module: e.target.value })} style={{ maxWidth: 200 }} />}
        <input aria-label="Dari tanggal" type="date" value={f.from} onChange={(e) => set({ from: e.target.value })} style={{ width: 'auto' }} />
        <input aria-label="Sampai tanggal" type="date" value={f.to} onChange={(e) => set({ to: e.target.value })} style={{ width: 'auto' }} />
      </div>
      <ErrorNote error={logs.error} />
      <section className="card table-wrap">
        {logs.loading ? <Loading what="log" /> : (logs.data ?? []).length === 0 ? <p className="muted">Tidak ada log untuk filter ini.</p> : tab === 'audit' ? (
          <table><thead><tr><th>Waktu</th><th>Pengguna</th><th>Aksi</th><th>Modul</th><th>IP</th><th>Perubahan</th></tr></thead>
            <tbody>{logs.data!.map((l: any) => (
              <tr key={l.id}><td className="muted">{fmtDate(l.at)}</td><td>{email(l.user_id)}</td><td>{l.action}</td><td><span className="tag">{l.table_name}</span></td><td className="mono">{l.ip ?? '–'}</td>
                <td><details><summary style={{ cursor: 'pointer' }}>Lihat</summary><pre className="code" style={{ maxHeight: 240, whiteSpace: 'pre-wrap' }}>{JSON.stringify(diff(l.old_data, l.new_data), null, 2)}</pre></details></td></tr>
            ))}</tbody></table>
        ) : tab === 'activity' ? (
          <table><thead><tr><th>Waktu</th><th>Pengguna</th><th>Aksi</th><th>Detail</th></tr></thead>
            <tbody>{logs.data!.map((l: any) => <tr key={l.id}><td className="muted">{fmtDate(l.at)}</td><td>{email(l.user_id)}</td><td>{l.action}</td><td className="mono muted">{JSON.stringify(l.detail)}</td></tr>)}</tbody></table>
        ) : (
          <table><thead><tr><th>Waktu</th><th>Pengguna</th><th>Run</th><th>Output</th></tr></thead>
            <tbody>{logs.data!.map((l: any) => <tr key={l.id}><td className="muted">{fmtDate(l.started_at)}</td><td>{email(l.triggered_by)}</td><td><Link href={`/history/${l.id}`}>{l.name}</Link></td>
              <td><details><summary style={{ cursor: 'pointer' }}>Lihat</summary><pre className="code" style={{ maxHeight: 240 }}>{l.log}</pre></details></td></tr>)}</tbody></table>
        )}
      </section>
    </main>
  );
}

// Tampilkan hanya kolom yang berubah: { kolom: [sebelum, sesudah] }
function diff(a: any, b: any) {
  if (!a || !b) return a ?? b;
  return Object.fromEntries(Object.keys({ ...a, ...b }).filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k])).map((k) => [k, [a[k], b[k]]]));
}
