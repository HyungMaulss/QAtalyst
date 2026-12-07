'use client';
import Link from 'next/link';
import { useMemo } from 'react';
import { supabase } from '@/lib/supabase/client';
import { useApp } from '@/components/Shell';
import { PassFailBars } from '@/components/charts';
import { openAgentDialog } from '@/components/AgentDialog';
import { Icon } from '@/components/icons';
import { Status, useLoad, fmtDate, fmtMs, Loading, ErrorNote } from '@/components/ui';

const DAY = 86400_000;
const pct = (runs: any[]) => {
  const done = runs.filter((r) => ['passed', 'failed', 'flaky'].includes(r.status));
  return done.length ? `${Math.round((done.filter((r) => r.status === 'passed').length / done.length) * 100)}%` : '–';
};

export default function Dashboard() {
  const { project, can, profile, environments, agent } = useApp();
  const since = useMemo(() => new Date(Date.now() - 30 * DAY).toISOString(), []);
  const runs = useLoad(() => supabase().from('runs').select('id, name, kind, status, source, started_at, duration_ms, summary').eq('project_id', project?.id ?? '').gte('started_at', since).order('started_at', { ascending: false }).limit(1000), [project?.id]);
  const cases = useLoad(() => supabase().from('run_cases').select('name, status, created_at, runs!inner(project_id, kind)').eq('runs.project_id', project?.id ?? '').eq('runs.kind', 'web').gte('created_at', since).order('created_at').limit(3000), [project?.id]);
  const quota = useLoad(() => (can('logs', 'view') ? supabase().rpc('quota_usage') : Promise.resolve({ data: null, error: null })), [profile.id]);

  const all = runs.data ?? [];
  const week = all.filter((r) => Date.parse(r.started_at) > Date.now() - 7 * DAY);
  const failing = all.filter((r) => r.status === 'failed').slice(0, 6);
  const lastLoad = all.find((r) => r.kind === 'load' && r.status !== 'running');
  const days = Array.from({ length: 30 }, (_, i) => {
    const d = new Date(Date.now() - (29 - i) * DAY);
    const key = d.toDateString();
    const rs = all.filter((r) => new Date(r.started_at).toDateString() === key);
    return { label: d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short' }), passed: rs.filter((r) => r.status === 'passed').length, failed: rs.filter((r) => r.status === 'failed').length, other: rs.filter((r) => !['passed', 'failed'].includes(r.status)).length };
  });
  // DSH-03: test yang statusnya berganti lulus↔gagal minimal 2 kali dalam 30 hari, atau ditandai flaky oleh runner.
  const flaky = useMemo(() => {
    const seq: Record<string, string[]> = {};
    for (const c of cases.data ?? []) if (c.status !== 'skipped') (seq[c.name] ??= []).push(c.status);
    return Object.entries(seq).map(([name, s]) => ({ name, flips: s.slice(1).filter((x, i) => x !== s[i]).length + s.filter((x) => x === 'flaky').length, runs: s.length }))
      .filter((f) => f.flips >= 2).sort((a, b) => b.flips - a.flips).slice(0, 8);
  }, [cases.data]);

  if (!project) return (
    <main className="page"><div className="card empty"><h1>Belum ada project</h1><p>Semua rekaman, environment, dan laporan dikelompokkan per project aplikasi yang dites.</p>
      {can('projects', 'create') ? <Link className="btn primary" href="/projects">Buat project pertama</Link> : <p>Minta QA Lead membuat project.</p>}</div></main>
  );

  return (
    <main className="page">
      <div className="page-head">
        <div><h1>{project.name}</h1><p className="muted">Ringkasan 30 hari terakhir</p></div>
        <div className="row">
          {can('recorder', 'create') && <Link className="btn primary" href="/recorder?new=1">Rekam Web</Link>}
          <button disabled title="Fase 2: Android">Rekam Mobile</button>
          {can('loadtest', 'create') && <Link className="btn" href="/load?new=1">Load Test Baru</Link>}
          {can('history', 'create') && <Link className="btn" href="/history?import=1">Import Report</Link>}
        </div>
      </div>
      <GettingStarted project={project} environments={environments} agent={agent} hasRuns={all.length > 0} />
      <ErrorNote error={runs.error} />
      {runs.loading ? <Loading what="ringkasan" /> : <>
        <div className="grid" style={{ gridTemplateColumns: 'minmax(0,2fr) minmax(0,1fr)' }}>
          <section className="card">
            <h2>Run gagal terbaru</h2>
            {failing.length === 0
              ? <p className="muted">Tidak ada run gagal dalam 30 hari.{all.length === 0 && ' Belum ada run sama sekali: rekam skenario lalu jalankan, atau import hasil CI.'}</p>
              : <div className="table-wrap"><table><tbody>{failing.map((r) => (
                <tr key={r.id}><td><Link href={`/history/${r.id}`}>{r.name}</Link></td><td><span className="tag">{r.kind}</span></td><td className="muted">{fmtDate(r.started_at)}</td><td><Status s={r.status} /></td></tr>
              ))}</tbody></table></div>}
          </section>
          <section className="card grid g2" style={{ alignContent: 'start' }}>
            <div className="stat"><div className="v">{all.length}</div><div className="k">Total run (30 hari)</div></div>
            <div className="stat"><div className="v">{pct(week)}</div><div className="k">Pass rate 7 hari</div></div>
            <div className="stat"><div className="v">{pct(all)}</div><div className="k">Pass rate 30 hari</div></div>
            <div className="stat"><div className="v">{lastLoad?.summary?.p95 != null ? `${Math.round(lastLoad.summary.p95)} ms` : '–'}</div><div className="k">p95 load test terakhir{lastLoad?.summary?.error_rate != null && ` · error ${(lastLoad.summary.error_rate * 100).toFixed(2)}%`}</div></div>
          </section>
        </div>
        <section className="card"><h2>Berapa run yang lulus dan gagal tiap hari?</h2><PassFailBars days={days} /></section>
        <div className="grid g2">
          <section className="card">
            <h2>Test flaky</h2>
            {flaky.length === 0 ? <p className="muted">Belum ada test yang lulus-gagal bergantian.</p> : (
              <table><thead><tr><th>Test</th><th>Pergantian status</th><th>Jumlah run</th></tr></thead>
                <tbody>{flaky.map((f) => <tr key={f.name}><td>{f.name}</td><td>{f.flips}</td><td>{f.runs}</td></tr>)}</tbody></table>
            )}
          </section>
          <section className="card">
            <h2>Durasi run terbaru</h2>
            {all.length === 0 ? <p className="muted">Belum ada run.</p> : (
              <table><tbody>{all.slice(0, 6).map((r) => <tr key={r.id}><td><Link href={`/history/${r.id}`}>{r.name}</Link></td><td className="muted">{fmtMs(r.duration_ms)}</td><td><Status s={r.status} /></td></tr>)}</tbody></table>
            )}
          </section>
        </div>
        {quota.data && <QuotaCard q={quota.data as any} />}
      </>}
    </main>
  );
}

// Hilang sendiri begitu semua langkah selesai; status dibaca dari data nyata, bukan centang manual.
function GettingStarted({ project, environments, agent, hasRuns }: { project: any; environments: any[]; agent: { online: boolean }; hasRuns: boolean }) {
  const recs = useLoad(() => supabase().from('recordings').select('id').eq('project_id', project.id).limit(1), [project.id]);
  const allow = useLoad(() => supabase().from('domain_allowlist').select('id').limit(1), []);
  if (recs.loading || allow.loading) return null;
  const items = [
    { done: true, what: 'Buat project', how: null },
    { done: environments.length > 0, what: 'Tambah environment (URL dan variabel)', how: <Link className="btn" href="/projects">Buka Project</Link> },
    { done: (allow.data?.length ?? 0) > 0, what: 'Daftarkan domain target di allowlist (wajib untuk load test)', how: <Link className="btn" href="/admin/allowlist">Buka Allowlist</Link> },
    { done: agent.online, what: 'Hubungkan QAtalyst Agent di laptop', how: <button className="btn" onClick={openAgentDialog}>Lihat caranya</button> },
    { done: (recs.data?.length ?? 0) > 0 || hasRuns, what: 'Rekam skenario pertama', how: <Link className="btn primary" href="/recorder?new=1">Rekam Web</Link> },
  ];
  const left = items.filter((i) => !i.done).length;
  if (!left) return null;
  const next = items.findIndex((i) => !i.done);
  return (
    <section className="card stack">
      <div className="row"><h2 style={{ margin: 0 }}>Mulai di sini</h2><span className="spacer" /><span className="muted">{items.length - left} dari {items.length} selesai</span></div>
      <div className="progress" role="progressbar" aria-valuemin={0} aria-valuemax={items.length} aria-valuenow={items.length - left}><div style={{ width: `${((items.length - left) / items.length) * 100}%` }} /></div>
      <ol className="checklist">{items.map((i, n) => (
        <li key={i.what} className={i.done ? 'done' : n === next ? 'next' : ''}>
          <span className="tick">{i.done && <Icon name="check" size={14} />}</span>
          <span className="what">{i.what}<span className="sr-only">{i.done ? ' (selesai)' : ' (belum)'}</span></span>
          {!i.done && i.how}
        </li>
      ))}</ol>
    </section>
  );
}

function QuotaCard({ q }: { q: { db_bytes: number; storage_bytes: number } }) {
  const items = [['Database', q.db_bytes, 500 * 1024 ** 2], ['Storage', q.storage_bytes, 1024 ** 3]] as const;
  return (
    <section className="card">
      <h2>Kuota Supabase Free</h2>
      <div className="grid g2">{items.map(([k, used, cap]) => {
        const p = (used / cap) * 100;
        return (
          <div key={k} className="stack" style={{ gap: 6 }}>
            <div className="row"><strong>{k}</strong><span className="spacer" /><span className={p >= 80 ? 'err' : 'muted'}>{(used / 1024 ** 2).toFixed(1)} MB dari {cap / 1024 ** 2} MB ({p.toFixed(0)}%){p >= 80 && ' · di atas 80%, kurangi retensi'}</span></div>
            <div style={{ height: 8, background: 'var(--panel-2)', borderRadius: 2 }}><div style={{ width: `${Math.min(p, 100)}%`, height: '100%', background: p >= 80 ? 'var(--fail)' : 'var(--accent)', borderRadius: 2 }} /></div>
          </div>
        );
      })}</div>
      <p className="muted" style={{ marginTop: 8 }}>Egress dan menit GitHub Actions dipantau di dasbor Supabase dan GitHub.</p>
    </section>
  );
}
