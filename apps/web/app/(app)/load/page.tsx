'use client';
import Link from 'next/link';
import { useState, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { emptyRequest, PRESETS, totalDuration, maxVus } from '@qatalyst/core';
import { supabase } from '@/lib/supabase/client';
import { useApp } from '@/components/Shell';
import { useLoad, fmtDate, Loading, ErrorNote } from '@/components/ui';

function LoadTests() {
  const { project, environment, can } = useApp();
  const router = useRouter();
  const sp = useSearchParams();
  const [showNew, setShowNew] = useState(sp.get('new') === '1');
  const [err, setErr] = useState('');
  const list = useLoad(() => supabase().from('load_tests').select('id, name, config, created_at').eq('project_id', project?.id ?? '').order('created_at', { ascending: false }), [project?.id]);

  async function create(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const name = new FormData(e.currentTarget).get('name') as string;
    const req = { ...emptyRequest(), url: environment?.base_url ?? 'https://' };
    const config = { requests: [req], stages: PRESETS.smoke(1), thresholds: { p95: 500, errorRate: 1 }, sleep: 1, preset: 'smoke', vus: 1 };
    const { data, error } = await supabase().from('load_tests').insert({ project_id: project.id, name, config }).select('id').single();
    if (error) return setErr(error.message);
    router.push(`/load/${data.id}`);
  }

  if (!project) return <main className="page"><div className="card empty"><p>Pilih atau buat project dulu.</p><Link className="btn" href="/projects">Ke Project</Link></div></main>;
  return (
    <main className="page">
      <div className="page-head">
        <div><h1>Load &amp; Performance Test</h1><p className="muted">Engine k6, dijalankan oleh Agent. Hanya untuk domain di allowlist.</p></div>
        {can('loadtest', 'create') && <button className="primary" onClick={() => setShowNew(!showNew)} aria-expanded={showNew}>Load test baru</button>}
      </div>
      {showNew && (
        <form className="card row" onSubmit={create}>
          <label className="f" style={{ flex: 1 }}><span>Nama</span><input name="name" required placeholder="API login & profil" /></label>
          <button className="primary" style={{ alignSelf: 'end' }}>Buat &amp; buka</button>
          {err && <div className="notice bad err" style={{ width: '100%' }}>{err}</div>}
        </form>
      )}
      <ErrorNote error={list.error} />
      <section className="card">
        {list.loading ? <Loading what="load test" /> : (list.data ?? []).length === 0 ? (
          <div className="empty"><p>Belum ada load test. Buat baru, lalu isi request manual atau import dari cURL, Postman, OpenAPI, atau HAR.</p></div>
        ) : (
          <div className="table-wrap"><table>
            <thead><tr><th>Nama</th><th>Request</th><th>VU maks.</th><th>Durasi</th><th>Dibuat</th></tr></thead>
            <tbody>{list.data!.map((t: any) => (
              <tr key={t.id}><td><Link href={`/load/${t.id}`}>{t.name}</Link></td><td>{t.config.requests?.length ?? 0}</td><td>{maxVus(t.config.stages)}</td><td>{totalDuration(t.config.stages)} dtk</td><td className="muted">{fmtDate(t.created_at)}</td></tr>
            ))}</tbody>
          </table></div>
        )}
      </section>
    </main>
  );
}

export default function Page() { return <Suspense><LoadTests /></Suspense>; }
