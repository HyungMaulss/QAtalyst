'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { supabase } from '@/lib/supabase/client';
import { useApp } from '@/components/Shell';
import { LineChart } from '@/components/charts';
import { Status, fmtDate, fmtMs, logActivity, Loading } from '@/components/ui';

export default function RunDetail() {
  const { id } = useParams<{ id: string }>();
  const { agent, can } = useApp();
  const sb = supabase();
  const [run, setRun] = useState<any>(null);
  const [cases, setCases] = useState<any[]>([]);
  const [metrics, setMetrics] = useState<any[]>([]);
  const [shots, setShots] = useState<Record<string, string>>({});
  const [err, setErr] = useState('');
  const [queued, setQueued] = useState(false);

  useEffect(() => {
    (async () => {
      const [{ data: r, error }, { data: c }, { data: m }] = await Promise.all([
        sb.from('runs').select('*').eq('id', id).single(),
        sb.from('run_cases').select('*').eq('run_id', id).order('idx'),
        sb.from('run_metrics').select('*').eq('run_id', id).order('t'),
      ]);
      if (error) return setErr(error.message);
      setRun(r); setCases(c ?? []); setMetrics(m ?? []);
      const paths = (c ?? []).map((x) => x.screenshot_path).filter(Boolean);
      if (paths.length) {
        const { data } = await sb.storage.from('screenshots').createSignedUrls(paths, 3600);
        setShots(Object.fromEntries((data ?? []).filter((d) => d.signedUrl).map((d) => [d.path!, d.signedUrl])));
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  async function rerun() {
    const { error } = await sb.from('jobs').insert({ type: 'replay', payload: { recording_id: run.recording_id, environment: run.environment } });
    if (error) return setErr(error.message);
    setQueued(true);
    await logActivity('run_test', { recording_id: run.recording_id, from_run: id });
  }

  if (err) return <main className="page"><div className="notice bad err">{err}</div></main>;
  if (!run) return <main className="page"><Loading what="detail run" /></main>;
  const count = (s: string) => cases.filter((c) => c.status === s).length;
  const s = run.summary ?? {};

  return (
    <main className="page">
      <div className="page-head">
        <div><p className="muted"><Link href="/history">History</Link> /</p><h1>{run.name}</h1>
          <p className="muted">{run.kind} · {{ agent: 'Agent', import: 'Import', ci: 'CI' }[run.source as string]}{s.format ? ` (${s.format})` : ''} · {run.environment ?? 'tanpa environment'} · {fmtDate(run.started_at)} · {fmtMs(run.duration_ms)}</p></div>
        <div className="row">
          <Status s={run.status} />
          {run.recording_id && <Link className="btn" href={`/recorder/${run.recording_id}`}>Buka rekaman</Link>}
          {run.recording_id && can('recorder', 'execute') && <button onClick={rerun} disabled={!agent.online || queued}>{queued ? 'Masuk antrean' : 'Jalankan ulang'}</button>}
          <button onClick={() => window.print()}>Cetak / PDF</button>
        </div>
      </div>

      {run.kind === 'load' ? <>
        <div className="grid g4">
          {[['p95', s.p95, 'ms'], ['p99', s.p99, 'ms'], ['RPS rata-rata', s.rps, ''], ['Error rate', s.error_rate != null ? s.error_rate * 100 : null, '%']].map(([k, v, u]) => (
            <div key={k as string} className="card stat"><div className="v">{v != null ? `${Number(v).toFixed(u === 'ms' ? 0 : 2)}${u}` : '–'}</div><div className="k">{k}</div></div>
          ))}
        </div>
        {metrics.length > 0 && <div className="grid g2">
          <section className="card"><h2>Berapa latensi p95 sepanjang test? (ms)</h2><LineChart label="Latensi p95" points={metrics.map((m) => ({ x: m.t, y: m.p95 }))} /></section>
          <section className="card"><h2>Berapa VU aktif sepanjang test?</h2><LineChart label="VU aktif" points={metrics.map((m) => ({ x: m.t, y: m.vus }))} /></section>
        </div>}
        <p className="muted">Load test dari satu laptop atau satu runner GitHub Actions; hasil tidak mewakili beban produksi penuh.</p>
      </> : (
        <div className="grid g4">
          {[['Lulus', 'passed'], ['Gagal', 'failed'], ['Flaky', 'flaky'], ['Dilewati', 'skipped']].map(([k, st]) => <div key={st} className="card stat"><div className={`v s-${st}`}>{count(st)}</div><div className="k">{k}</div></div>)}
        </div>
      )}

      <section className="card">
        <h2>{run.kind === 'load' ? 'Threshold' : run.source === 'agent' ? 'Langkah' : 'Test case'} ({cases.length})</h2>
        {cases.length === 0 && (s.thresholds ?? []).length === 0 ? <p className="muted">Tidak ada detail per langkah untuk run ini.</p> : (
          <div className="table-wrap"><table>
            <thead><tr><th>#</th><th>Nama</th><th>Status</th><th>Durasi</th><th>Detail</th></tr></thead>
            <tbody>{(cases.length ? cases : s.thresholds).map((c: any, i: number) => (
              <tr key={c.id ?? i}>
                <td className="muted">{i + 1}</td><td>{c.name}</td><td><Status s={c.status} /></td><td>{fmtMs(c.duration_ms)}</td>
                <td>{c.error && <pre className="code" style={{ maxHeight: 160, whiteSpace: 'pre-wrap' }}>{c.error}</pre>}
                  {c.screenshot_path && shots[c.screenshot_path] && <a href={shots[c.screenshot_path]} target="_blank" rel="noreferrer"><img src={shots[c.screenshot_path]} alt={`Screenshot saat langkah ${i + 1} gagal`} width={320} style={{ height: 'auto', border: '1px solid var(--line)', borderRadius: 4, marginTop: 6 }} /></a>}</td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
      </section>

      {run.log && <section className="card"><h2>Execution log</h2><pre className="code">{run.log}</pre></section>}
      {run.source === 'agent' && run.kind === 'web' && <p className="muted">Video dan trace tidak disimpan di server (kuota storage gratis 1 GB). Screenshot disimpan 14 hari.</p>}
    </main>
  );
}
