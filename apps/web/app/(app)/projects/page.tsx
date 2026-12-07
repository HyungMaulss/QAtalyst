'use client';
import { useState } from 'react';
import { supabase } from '@/lib/supabase/client';
import { useApp } from '@/components/Shell';
import { useLoad, Loading, ErrorNote } from '@/components/ui';

const kv = (o: Record<string, string>) => Object.entries(o ?? {}).map(([k, v]) => `${k}=${v}`).join('\n');
const parseKv = (t: string) => Object.fromEntries(t.split('\n').map((l) => l.split('=')).filter((p) => p[0]?.trim()).map(([k, ...v]) => [k.trim(), v.join('=').trim()]));

export default function Projects() {
  const { project, setProjectId, reloadProjects, projects, can } = useApp();
  const sb = supabase();
  const [msg, setMsg] = useState<{ bad?: boolean; text: string } | null>(null);
  const [showToken, setShowToken] = useState(false);
  const envs = useLoad(() => sb.from('environments').select('*').eq('project_id', project?.id ?? '').order('name'), [project?.id]);
  const done = (error: any, text: string) => setMsg(error ? { bad: true, text: error.message } : { text });

  async function createProject(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget, fd = new FormData(form);
    const { data, error } = await sb.from('projects').insert({ name: fd.get('name'), description: fd.get('description') || null }).select('id').single();
    done(error, 'Project dibuat.');
    if (data) { await reloadProjects(); setProjectId(data.id); form.reset(); }
  }
  async function saveEnv(e: React.FormEvent<HTMLFormElement>, env?: any) {
    e.preventDefault();
    const form = e.currentTarget, fd = new FormData(form);
    const row = {
      project_id: project.id, name: String(fd.get('name')).trim(), base_url: fd.get('base_url') || null,
      variables: parseKv(String(fd.get('variables') ?? '')),
      secret_names: String(fd.get('secrets') ?? '').split(',').map((s) => s.trim().toUpperCase()).filter(Boolean),
    };
    const { error } = env ? await sb.from('environments').update(row).eq('id', env.id) : await sb.from('environments').insert(row);
    done(error, 'Environment disimpan.');
    if (!error) { envs.reload(); if (!env) form.reset(); }
  }
  async function regenerate() {
    if (!confirm('Token lama langsung tidak berlaku. Pipeline CI harus diperbarui. Lanjutkan?')) return;
    const token = Array.from(crypto.getRandomValues(new Uint8Array(24)), (b) => b.toString(16).padStart(2, '0')).join('');
    const { error } = await sb.from('projects').update({ ingest_token: token }).eq('id', project.id);
    done(error, 'Ingest token diganti.');
    await reloadProjects();
  }
  async function removeProject() {
    if (!confirm(`Hapus project "${project.name}" beserta semua rekaman, load test, dan riwayatnya? Tindakan ini tidak bisa dibatalkan.`)) return;
    const { error } = await sb.from('projects').delete().eq('id', project.id);
    done(error, 'Project dihapus.');
    if (!error) await reloadProjects();
  }

  const envForm = (env?: any) => (
    <form onSubmit={(e) => saveEnv(e, env)} className="grid g2" style={{ alignItems: 'end' }}>
      <fieldset disabled={!can('projects', 'edit')} style={{ display: 'contents' }}>
        <label className="f"><span>Nama</span><input name="name" required defaultValue={env?.name} placeholder="staging" /></label>
        <label className="f"><span>Base URL</span><input name="base_url" type="url" defaultValue={env?.base_url ?? ''} placeholder="https://staging.aplikasi.id" /></label>
        <label className="f"><span>Variabel non-rahasia (NAMA=nilai per baris)</span><textarea name="variables" rows={3} defaultValue={kv(env?.variables)} placeholder="TENANT=demo" /></label>
        <label className="f"><span>Nama variabel rahasia (pisahkan koma). Nilainya diisi di .env laptop/CI, tidak disimpan di server.</span><input name="secrets" defaultValue={(env?.secret_names ?? []).join(', ')} placeholder="PASSWORD, API_KEY" /></label>
        <div className="row">
          <button className="primary sm">{env ? 'Simpan' : 'Tambah environment'}</button>
          {env && can('projects', 'edit') && <button type="button" className="danger sm" onClick={async () => { const { error } = await sb.from('environments').delete().eq('id', env.id); done(error, 'Environment dihapus.'); envs.reload(); }}>Hapus</button>}
        </div>
      </fieldset>
    </form>
  );

  return (
    <main className="page">
      <div className="page-head"><div><h1>Project &amp; Environment</h1><p className="muted">Rekaman, load test, dan laporan dikelompokkan per project.</p></div></div>
      {msg && <div className={`notice ${msg.bad ? 'bad err' : ''}`} role={msg.bad ? 'alert' : 'status'}>{msg.text}</div>}
      {can('projects', 'create') && (
        <form className="card grid g3" onSubmit={createProject} style={{ alignItems: 'end' }}>
          <label className="f"><span>Nama project baru</span><input name="name" required placeholder="Aplikasi Kasir" /></label>
          <label className="f"><span>Deskripsi</span><input name="description" placeholder="Web admin dan API" /></label>
          <button className="primary">Buat project</button>
        </form>
      )}
      {!project ? <div className="card empty"><p>{projects.length ? 'Pilih project di header.' : 'Belum ada project.'}</p></div> : <>
        <section className="card stack">
          <div className="row"><h2 style={{ margin: 0 }}>{project.name}</h2><span className="spacer" />{can('projects', 'delete') && <button className="danger sm" onClick={removeProject}>Hapus project</button>}</div>
          {project.description && <p className="muted">{project.description}</p>}
          {can('projects', 'edit') && <div className="stack" style={{ gap: 6 }}>
            <strong>Ingest token CI (RPT-09)</strong>
            <div className="row"><code className="tag" style={{ padding: '4px 8px' }}>{showToken ? project.ingest_token : '•'.repeat(24)}</code>
              <button className="sm" onClick={() => setShowToken(!showToken)}>{showToken ? 'Sembunyikan' : 'Tampilkan'}</button>
              <button className="sm" onClick={() => navigator.clipboard.writeText(project.ingest_token)}>Salin</button>
              <button className="sm danger" onClick={regenerate}>Ganti token</button></div>
            <pre className="code">{`curl -X POST "${typeof location !== 'undefined' ? location.origin : ''}/api/ingest?name=Regresi&env=staging" \\\n  -H "Authorization: Bearer $QATALYST_INGEST_TOKEN" \\\n  --data-binary @test-results/junit.xml`}</pre>
          </div>}
        </section>
        <section className="card stack">
          <h2 style={{ margin: 0 }}>Environment</h2>
          <ErrorNote error={envs.error} />
          {envs.loading ? <Loading what="environment" /> : (envs.data ?? []).map((env: any) => <div key={env.id} className="card">{envForm(env)}</div>)}
          {can('projects', 'edit') && <div className="card">{envForm()}</div>}
        </section>
      </>}
    </main>
  );
}
