'use client';
import Link from 'next/link';
import { useState, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { parseReport } from '@qatalyst/core';
import { supabase } from '@/lib/supabase/client';
import { useApp } from '@/components/Shell';
import { Status, useLoad, fmtDate, fmtMs, logActivity, Loading, ErrorNote } from '@/components/ui';

function History() {
  const { project, environment, profile, can } = useApp();
  const sp = useSearchParams();
  const [f, setF] = useState({ q: '', status: '', kind: '', from: '', to: '', tag: '', mine: false });
  const [limit, setLimit] = useState(50);
  const [showImport, setShowImport] = useState(sp.get('import') === '1');
  const [msg, setMsg] = useState<{ bad?: boolean; text: string } | null>(null);
  const runs = useLoad(() => {
    let q = supabase().from('runs').select('id, name, kind, source, status, environment, tags, started_at, duration_ms').eq('project_id', project?.id ?? '').order('started_at', { ascending: false }).limit(limit + 1);
    if (f.q) q = q.ilike('name', `%${f.q}%`);
    if (f.status) q = q.eq('status', f.status);
    if (f.kind) q = q.eq('kind', f.kind);
    if (f.from) q = q.gte('started_at', new Date(f.from).toISOString());
    if (f.to) q = q.lt('started_at', new Date(Date.parse(f.to) + 86400_000).toISOString());
    if (f.tag) q = q.contains('tags', [f.tag]);
    if (f.mine) q = q.eq('triggered_by', profile.id);
    return q;
  }, [project?.id, f, limit]);

  async function importFile(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const file = fd.get('file') as File;
    try {
      const r = parseReport(await file.text());
      const sb = supabase();
      const tags = String(fd.get('tags') || '').split(',').map((t) => t.trim()).filter(Boolean);
      const { data: run, error } = await sb.from('runs').insert({
        project_id: project.id, kind: r.kind, source: 'import', name: String(fd.get('name') || file.name), status: r.status,
        environment: environment?.name ?? null, tags, duration_ms: r.duration_ms, summary: { ...r.summary, format: r.format },
      }).select('id').single();
      if (error) throw error;
      for (let i = 0; i < r.cases.length; i += 500) {
        const { error: e2 } = await sb.from('run_cases').insert(r.cases.slice(i, i + 500).map((c: any, j: number) => ({ ...c, run_id: run.id, idx: i + j })));
        if (e2) throw e2;
      }
      await logActivity('import_report', { run_id: run.id, format: r.format, cases: r.cases.length });
      setMsg({ text: `${r.format}: ${r.cases.length} test case diimpor.` });
      e.currentTarget?.reset();
      runs.reload();
    } catch (err: any) { setMsg({ bad: true, text: err.message }); }
  }

  if (!project) return <main className="page"><div className="card empty"><p>Pilih atau buat project dulu.</p></div></main>;
  const set = (patch: Partial<typeof f>) => { setF({ ...f, ...patch }); setLimit(50); };
  const rows = (runs.data ?? []).slice(0, limit), more = (runs.data ?? []).length > limit;
  return (
    <main className="page">
      <div className="page-head">
        <div><h1>History &amp; Report</h1><p className="muted">Semua run: dari Agent, GitHub Actions, dan hasil CI yang diimpor.</p></div>
        {can('history', 'create') && <button className="primary" onClick={() => setShowImport(!showImport)} aria-expanded={showImport}>Import hasil CI</button>}
      </div>
      {showImport && (
        <form className="card grid g4" onSubmit={importFile} style={{ alignItems: 'end' }}>
          <label className="f" style={{ gridColumn: 'span 2' }}><span>File (JUnit XML, Playwright JSON, k6 summary JSON)</span><input name="file" type="file" accept=".xml,.json" required /></label>
          <label className="f"><span>Nama run (opsional)</span><input name="name" placeholder="Regresi malam" /></label>
          <label className="f"><span>Tag (pisahkan koma)</span><input name="tags" placeholder="regresi, sprint-12" /></label>
          <p className="muted" style={{ gridColumn: 'span 3' }}>Dari pipeline CI, kirim otomatis ke <code>/api/ingest</code> dengan ingest token project (menu Project).</p>
          <button className="primary">Import</button>
        </form>
      )}
      {msg && <div className={`notice ${msg.bad ? 'bad err' : ''}`} role={msg.bad ? 'alert' : 'status'}>{msg.text}</div>}
      <section className="card stack">
        <div className="filter-chips" role="group" aria-label="Filter status">
          {[['', 'Semua'], ['failed', 'Gagal'], ['flaky', 'Flaky'], ['passed', 'Lulus'], ['running', 'Berjalan'], ['cancelled', 'Dibatalkan']].map(([v, l]) => (
            <button key={v} aria-pressed={f.status === v} onClick={() => set({ status: v })}>{l}</button>
          ))}
        </div>
        <div className="row">
          <input aria-label="Cari nama run" placeholder="Cari nama run" value={f.q} onChange={(e) => set({ q: e.target.value })} style={{ maxWidth: 220 }} />
          <select aria-label="Jenis" value={f.kind} onChange={(e) => set({ kind: e.target.value })} style={{ width: 'auto' }}><option value="">Semua jenis</option><option value="web">UI web</option><option value="mobile">Mobile</option><option value="load">Load</option></select>
          <input aria-label="Dari tanggal" type="date" value={f.from} onChange={(e) => set({ from: e.target.value })} style={{ width: 'auto' }} />
          <input aria-label="Sampai tanggal" type="date" value={f.to} onChange={(e) => set({ to: e.target.value })} style={{ width: 'auto' }} />
          <input aria-label="Tag" placeholder="Tag" value={f.tag} onChange={(e) => set({ tag: e.target.value })} style={{ maxWidth: 140 }} />
          <label className="row"><input type="checkbox" checked={f.mine} onChange={(e) => set({ mine: e.target.checked })} /> Milik saya</label>
        </div>
        <ErrorNote error={runs.error} />
        {runs.loading && !rows.length ? <Loading what="riwayat" /> : rows.length === 0 ? (
          <div className="empty"><p>Tidak ada run yang cocok. Ubah filter, replay rekaman lewat Agent, atau import hasil CI.</p></div>
        ) : (
          <div className="table-wrap"><table>
            <thead><tr><th>Run</th><th>Status</th><th>Jenis</th><th>Pemicu</th><th>Environment</th><th>Durasi</th><th>Mulai</th></tr></thead>
            <tbody>{rows.map((r: any) => (
              <tr key={r.id}>
                <td><Link href={`/history/${r.id}`}>{r.name}</Link> {r.tags?.map((t: string) => <span key={t} className="tag">{t}</span>)}</td>
                <td><Status s={r.status} /></td><td>{r.kind}</td><td>{{ agent: 'Agent', import: 'Import', ci: 'CI' }[r.source as string]}</td>
                <td>{r.environment ?? '–'}</td><td>{fmtMs(r.duration_ms)}</td><td className="muted">{fmtDate(r.started_at)}</td>
              </tr>
            ))}</tbody>
          </table>
          {more && <div className="row" style={{ justifyContent: 'center', marginTop: 12 }}><button onClick={() => setLimit(limit + 50)} disabled={runs.loading}>{runs.loading ? 'Memuat…' : `Tampilkan 50 lagi`}</button></div>}
          </div>
        )}
      </section>
    </main>
  );
}

export default function Page() { return <Suspense><History /></Suspense>; }
