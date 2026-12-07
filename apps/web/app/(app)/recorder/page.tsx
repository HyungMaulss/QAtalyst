'use client';
import Link from 'next/link';
import { useState, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { FRAMEWORKS } from '@qatalyst/core';
import { supabase } from '@/lib/supabase/client';
import { useApp } from '@/components/Shell';
import { useLoad, fmtDate, Loading, ErrorNote } from '@/components/ui';

function Recordings() {
  const { project, environment, can } = useApp();
  const router = useRouter();
  const sp = useSearchParams();
  const [showNew, setShowNew] = useState(sp.get('new') === '1');
  const [err, setErr] = useState('');
  const list = useLoad(() => supabase().from('recordings').select('id, name, start_url, framework, created_at, steps(count)').eq('project_id', project?.id ?? '').order('created_at', { ascending: false }), [project?.id]);

  async function create(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const { data, error } = await supabase().from('recordings').insert({
      project_id: project.id, environment_id: environment?.id ?? null, name: fd.get('name'), start_url: fd.get('url'), framework: fd.get('framework'),
    }).select('id').single();
    if (error) return setErr(error.message);
    router.push(`/recorder/${data.id}`);
  }

  if (!project) return <main className="page"><div className="card empty"><p>Pilih atau buat project dulu.</p><Link className="btn" href="/projects">Ke Project</Link></div></main>;
  return (
    <main className="page">
      <div className="page-head">
        <div><h1>Web Recorder</h1><p className="muted">Rekam sekali, ekspor ke Playwright, Cypress, atau Selenium.</p></div>
        {can('recorder', 'create') && <button className="primary" onClick={() => setShowNew(!showNew)} aria-expanded={showNew}>Rekaman baru</button>}
      </div>
      {showNew && (
        <form className="card grid g4" onSubmit={create} style={{ alignItems: 'end' }}>
          <label className="f"><span>Nama skenario</span><input name="name" required placeholder="Login berhasil" /></label>
          <label className="f" style={{ gridColumn: 'span 2' }}><span>URL awal</span><input name="url" type="url" required defaultValue={environment?.base_url ?? ''} placeholder="https://staging.aplikasi.id/login" /></label>
          <label className="f"><span>Framework preview</span><select name="framework">{Object.entries(FRAMEWORKS).map(([k, v]) => <option key={k} value={k}>{v as string}</option>)}</select></label>
          <p className="muted" style={{ gridColumn: 'span 3' }}>Framework bisa diganti kapan saja tanpa merekam ulang.</p>
          <button className="primary">Buat &amp; buka</button>
          {err && <div className="notice bad err" style={{ gridColumn: '1/-1' }}>{err}</div>}
        </form>
      )}
      <ErrorNote error={list.error} />
      <section className="card">
        {list.loading ? <Loading what="rekaman" /> : (list.data ?? []).length === 0 ? (
          <div className="empty"><p>Belum ada rekaman di project ini. Buat rekaman baru, lalu klik Mulai Rekam dengan Agent tersambung.</p></div>
        ) : (
          <div className="table-wrap"><table>
            <thead><tr><th>Skenario</th><th>URL awal</th><th>Langkah</th><th>Framework</th><th>Dibuat</th></tr></thead>
            <tbody>{list.data!.map((r: any) => (
              <tr key={r.id}><td><Link href={`/recorder/${r.id}`}>{r.name}</Link></td><td className="mono muted">{r.start_url}</td><td>{r.steps?.[0]?.count ?? 0}</td><td>{(FRAMEWORKS as any)[r.framework]}</td><td className="muted">{fmtDate(r.created_at)}</td></tr>
            ))}</tbody>
          </table></div>
        )}
      </section>
    </main>
  );
}

export default function Page() { return <Suspense><Recordings /></Suspense>; }
