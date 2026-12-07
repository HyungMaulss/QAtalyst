'use client';
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useParams } from 'next/navigation';
import { PRESETS, emptyRequest, importRequests, k6Script, jmeterPlan, totalDuration, maxVus, slug } from '@qatalyst/core';
import { supabase } from '@/lib/supabase/client';
import { useApp } from '@/components/Shell';
import { bugi } from '@/components/Bugi';
import { LineChart } from '@/components/charts';
import { Status, download, logActivity, Loading } from '@/components/ui';
import { openAgentDialog } from '@/components/AgentDialog';

// Header/query/extract diedit sebagai teks per baris: "Nama: nilai", "kunci=nilai", "var = json.path".
const toText = (o: Record<string, string> = {}, sep: string) => Object.entries(o).map(([k, v]) => `${k}${sep}${v}`).join('\n');
const fromText = (t: string, sep: string) => Object.fromEntries(t.split('\n').map((l) => { const i = l.indexOf(sep); return i > 0 ? [l.slice(0, i).trim(), l.slice(i + sep.length).trim()] : null; }).filter(Boolean) as [string, string][]);
const hostOf = (u: string) => { try { return new URL(u).hostname.toLowerCase(); } catch { return null; } };

function TextMap({ label, value, sep, placeholder, onChange }: { label: string; value: Record<string, string>; sep: string; placeholder: string; onChange: (v: Record<string, string>) => void }) {
  const [text, setText] = useState(toText(value, sep));
  return <label className="f"><span>{label}</span><textarea rows={3} value={text} placeholder={placeholder} onChange={(e) => { setText(e.target.value); onChange(fromText(e.target.value, sep)); }} /></label>;
}

export default function LoadTestPage() {
  const { id } = useParams<{ id: string }>();
  const { profile, agent, environment, can } = useApp();
  const sb = supabase();
  const [test, setTest] = useState<any>(null);
  const [cfg, setCfg] = useState<any>(null);
  const [open, setOpen] = useState(0);
  const [dirty, setDirty] = useState(false);
  const [allow, setAllow] = useState<string[]>([]);
  const [job, setJob] = useState<any>(null);
  const [run, setRun] = useState<any>(null);
  const [metrics, setMetrics] = useState<any[]>([]);
  const [msg, setMsg] = useState<{ bad?: boolean; text: string } | null>(null);
  const [importText, setImportText] = useState('');
  const role = profile.role ?? {};

  useEffect(() => {
    (async () => {
      const [{ data: t, error }, { data: al }, { data: jobs }] = await Promise.all([
        sb.from('load_tests').select('*').eq('id', id).single(),
        sb.from('domain_allowlist').select('domain'),
        sb.from('jobs').select('*').eq('payload->>load_test_id', id).order('created_at', { ascending: false }).limit(1),
      ]);
      if (error) return setMsg({ bad: true, text: error.message });
      setTest(t); setCfg(t.config); setAllow((al ?? []).map((a) => a.domain)); setJob(jobs?.[0] ?? null);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  // Realtime: status job, ringkasan run, dan metrik per 5 detik.
  useEffect(() => {
    const ch = sb.channel(`load-${id}`).on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'jobs', filter: `user_id=eq.${profile.id}` }, (p: any) => {
      setJob((j: any) => (j && j.id === p.new.id ? p.new : j));
    }).subscribe();
    return () => { sb.removeChannel(ch); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);
  useEffect(() => {
    if (!job?.run_id) return;
    sb.from('runs').select('*').eq('id', job.run_id).single().then(({ data }) => setRun(data));
    sb.from('run_metrics').select('*').eq('run_id', job.run_id).order('t').then(({ data }) => setMetrics(data ?? []));
    const ch = sb.channel(`run-${job.run_id}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'run_metrics', filter: `run_id=eq.${job.run_id}` }, (p: any) => setMetrics((m) => [...m.filter((x) => x.id !== p.new.id), p.new].sort((a, b) => a.t - b.t)))
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'runs', filter: `id=eq.${job.run_id}` }, (p: any) => {
        setRun(p.new);
        if (p.new.status === 'passed') bugi('happy', 'Load test lulus semua threshold.');
        if (p.new.status === 'failed') bugi('panic', 'Load test melanggar threshold atau gagal.', { label: 'Lihat penyebab', href: `/history/${p.new.id}` });
      })
      .subscribe();
    return () => { sb.removeChannel(ch); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [job?.run_id]);

  const set = (patch: any) => { setCfg((c: any) => ({ ...c, ...patch })); setDirty(true); };
  const setReq = (i: number, patch: any) => set({ requests: cfg.requests.map((r: any, j: number) => (j === i ? { ...r, ...patch } : r)) });
  const blocked = useMemo(() => (cfg?.requests ?? []).map((r: any) => hostOf(r.url)).filter((h: string | null) => !h || !allow.some((d) => h === d || h.endsWith('.' + d))), [cfg, allow]);
  const total = cfg ? totalDuration(cfg.stages) : 0, peak = cfg ? maxVus(cfg.stages) : 0;
  const overLimit = peak > role.max_vus || total > role.max_duration_s;
  const active = job && ['queued', 'running', 'stopping'].includes(job.status);

  async function save() {
    const { error } = await sb.from('load_tests').update({ config: cfg, updated_at: new Date().toISOString() }).eq('id', id);
    if (error) return setMsg({ bad: true, text: error.message });
    setDirty(false); setMsg({ text: 'Tersimpan.' });
  }
  async function start() {
    if (dirty) await save();
    setMsg(null); setMetrics([]); setRun(null);
    const { data, error } = await sb.from('jobs').insert({ type: 'load', payload: { load_test_id: id, project_id: test.project_id, name: test.name, config: cfg, environment: environment?.name ?? null } }).select().single();
    if (error) return setMsg({ bad: true, text: error.message });
    setJob(data);
    await logActivity('run_load_test', { load_test_id: id, vus: peak, duration_s: total });
  }
  const stop = async () => { await sb.from('jobs').update({ status: job.status === 'queued' ? 'cancelled' : 'stopping' }).eq('id', job.id); };
  function doImport(text: string) {
    try {
      const { source, requests } = importRequests(text);
      if (!requests.length) throw new Error(`Tidak ada request di ${source}`);
      const keep = cfg.requests.filter((r: any) => r.url && r.url !== 'https://');
      set({ requests: [...keep, ...requests] });
      setOpen(keep.length); setImportText('');
      setMsg({ text: `${requests.length} request diimpor dari ${source}.` });
    } catch (e: any) { setMsg({ bad: true, text: e.message }); }
  }
  async function exportAs(kind: 'k6' | 'jmx') {
    if (kind === 'k6') download(`${slug(test.name)}.k6.js`, k6Script(cfg), 'text/javascript');
    else download(`${slug(test.name)}.jmx`, jmeterPlan(cfg), 'application/xml');
    await logActivity('export', { load_test_id: id, kind });
  }

  if (!cfg) return <main className="page">{msg ? <div className="notice bad err">{msg.text}</div> : <Loading what="load test" />}</main>;
  const editable = can('loadtest', 'edit');
  const last = metrics[metrics.length - 1];

  return (
    <main className="page">
      <div className="page-head">
        <div><p className="muted"><Link href="/load">Load Test</Link> /</p><h1>{test.name}</h1></div>
        <div className="row">
          {job && <Status s={job.status} />}
          {editable && <button onClick={save} disabled={!dirty}>{dirty ? 'Simpan' : 'Tersimpan'}</button>}
          {active
            ? <button className="danger" onClick={stop}>Stop darurat</button>
            : <button className="primary" onClick={start} disabled={!agent.online || !can('loadtest', 'execute') || blocked.length > 0 || overLimit}>Jalankan</button>}
          {can('loadtest', 'export') && <><button onClick={() => exportAs('k6')}>Export k6</button><button onClick={() => exportAs('jmx')}>Export JMeter</button></>}
        </div>
      </div>
      {msg && <div className={`notice ${msg.bad ? 'bad err' : ''}`} role={msg.bad ? 'alert' : 'status'}>{msg.text}</div>}
      {!agent.online && <div className="notice action"><span>Agent belum tersambung. Load test dijalankan k6 di laptop Anda lewat QAtalyst Agent.</span><button className="primary sm" onClick={openAgentDialog}>Hubungkan Agent</button></div>}
      {blocked.length > 0 && <div className="notice bad">Domain belum di allowlist: <code>{[...new Set(blocked)].join(', ') || 'URL tidak valid'}</code>. Minta Super Admin menambahkannya di Allowlist Domain.</div>}
      {overLimit && <div className="notice bad">Melebihi batas role {role.name}: maks. {role.max_vus} VU dan {role.max_duration_s} detik.</div>}

      <div className="grid" style={{ gridTemplateColumns: 'minmax(0,1.3fr) minmax(0,1fr)' }}>
        <section className="card stack">
          <div className="row"><h2 className="sec-title"><span className="num">1</span>Request <span className="muted">({cfg.requests.length})</span></h2><span className="spacer" />
            {editable && <button className="sm" onClick={() => { set({ requests: [...cfg.requests, { ...emptyRequest(), name: `Request ${cfg.requests.length + 1}` }] }); setOpen(cfg.requests.length); }}>Tambah request</button>}</div>
          {editable && <details className="notice">
            <summary style={{ cursor: 'pointer', fontWeight: 600 }}>Import dari cURL, Postman v2.1, OpenAPI 3, atau HAR</summary>
            <div className="stack" style={{ marginTop: 8 }}>
              <textarea rows={4} value={importText} onChange={(e) => setImportText(e.target.value)} placeholder={"curl 'https://staging.aplikasi.id/api/login' -H 'Content-Type: application/json' --data-raw '{\"email\":\"qa@kantor.id\"}'"} />
              <div className="row"><button className="sm primary" disabled={!importText.trim()} onClick={() => doImport(importText)}>Import teks</button>
                <label className="btn sm">Pilih file JSON/HAR<input type="file" accept=".json,.har" hidden onChange={async (e) => { const f = e.target.files?.[0]; if (f) doImport(await f.text()); e.target.value = ''; }} /></label></div>
            </div>
          </details>}
          {cfg.requests.map((r: any, i: number) => (
            <fieldset key={i} disabled={!editable} className="card" style={{ padding: 12, margin: 0 }}>
              <div className="row" style={{ cursor: 'pointer' }} onClick={() => setOpen(open === i ? -1 : i)}>
                <span className="tag">{r.method}</span><strong style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.name}</strong>
                <span className="muted mono" style={{ maxWidth: '40%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.url}</span>
                <button type="button" className="ghost sm" aria-expanded={open === i}>{open === i ? 'Tutup' : 'Ubah'}</button>
              </div>
              {open === i && <div className="stack" style={{ marginTop: 12 }}>
                <div className="row" style={{ flexWrap: 'nowrap' }}>
                  <select aria-label="Method" value={r.method} onChange={(e) => setReq(i, { method: e.target.value })} style={{ width: 110 }}>{['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'].map((m) => <option key={m}>{m}</option>)}</select>
                  <input aria-label="URL" className="mono" value={r.url} onChange={(e) => setReq(i, { url: e.target.value })} />
                </div>
                <label className="f"><span>Nama</span><input value={r.name} onChange={(e) => setReq(i, { name: e.target.value })} /></label>
                <div className="grid g2">
                  <TextMap label="Header (Nama: nilai)" sep=":" value={r.headers} placeholder="Accept: application/json" onChange={(v) => setReq(i, { headers: v })} />
                  <TextMap label="Query (kunci=nilai)" sep="=" value={r.query} placeholder="page=1" onChange={(v) => setReq(i, { query: v })} />
                </div>
                <div className="grid g2">
                  <label className="f"><span>Auth</span><select value={r.auth?.type ?? 'none'} onChange={(e) => setReq(i, { auth: { type: e.target.value } })}>
                    <option value="none">Tanpa auth</option><option value="bearer">Bearer token</option><option value="basic">Basic</option><option value="apikey">API key (header)</option></select></label>
                  {r.auth?.type === 'bearer' && <label className="f"><span>Token (boleh {'{{token}}'})</span><input className="mono" value={r.auth.token ?? ''} onChange={(e) => setReq(i, { auth: { ...r.auth, token: e.target.value } })} /></label>}
                  {r.auth?.type === 'basic' && <div className="row" style={{ flexWrap: 'nowrap' }}><input aria-label="Username" placeholder="Username" value={r.auth.username ?? ''} onChange={(e) => setReq(i, { auth: { ...r.auth, username: e.target.value } })} /><input aria-label="Password" type="password" placeholder="Password" value={r.auth.password ?? ''} onChange={(e) => setReq(i, { auth: { ...r.auth, password: e.target.value } })} /></div>}
                  {r.auth?.type === 'apikey' && <div className="row" style={{ flexWrap: 'nowrap' }}><input aria-label="Nama header" placeholder="X-API-Key" value={r.auth.key ?? ''} onChange={(e) => setReq(i, { auth: { ...r.auth, key: e.target.value } })} /><input aria-label="Nilai" placeholder="Nilai" value={r.auth.value ?? ''} onChange={(e) => setReq(i, { auth: { ...r.auth, value: e.target.value } })} /></div>}
                </div>
                <label className="f"><span>Body</span><select value={r.bodyType} onChange={(e) => setReq(i, { bodyType: e.target.value })}>
                  <option value="none">Tanpa body</option><option value="json">JSON</option><option value="form">x-www-form-urlencoded (a=1&amp;b=2)</option><option value="raw">Raw</option></select></label>
                {r.bodyType !== 'none' && <textarea aria-label="Isi body" rows={5} value={r.body} onChange={(e) => setReq(i, { body: e.target.value })} placeholder={'{"email": "qa@kantor.id"}'} />}
                {r.bodyType === 'json' && r.body && (() => { try { JSON.parse(r.body.replace(/\{\{\s*[\w.-]+\s*\}\}/g, '0')); return null; } catch { return <p className="warn">Body bukan JSON valid.</p>; } })()}
                <TextMap label="Ambil variabel dari respons JSON (var = path), dipakai request berikutnya sebagai {{var}}" sep="=" value={r.extract} placeholder="token = data.token" onChange={(v) => setReq(i, { extract: v })} />
                {editable && cfg.requests.length > 1 && <button type="button" className="danger sm" style={{ justifySelf: 'start' }} onClick={() => { set({ requests: cfg.requests.filter((_: any, j: number) => j !== i) }); setOpen(-1); }}>Hapus request</button>}
              </div>}
            </fieldset>
          ))}
        </section>

        <div className="stack" style={{ gap: 16, alignContent: 'start' }}>
          <fieldset disabled={!editable} className="card stack" style={{ margin: 0 }}>
            <h2 className="sec-title"><span className="num">2</span>Beban</h2>
            <div className="grid g2">
              <label className="f"><span>Preset</span><select value={cfg.preset ?? 'custom'} onChange={(e) => e.target.value === 'custom' ? set({ preset: 'custom' }) : set({ preset: e.target.value, stages: (PRESETS as any)[e.target.value](cfg.vus ?? 10) })}>
                <option value="smoke">Smoke</option><option value="load">Load</option><option value="stress">Stress</option><option value="spike">Spike</option><option value="soak">Soak</option><option value="custom">Custom</option></select></label>
              <label className="f"><span>VU dasar</span><input type="number" min={1} value={cfg.vus ?? 10} onChange={(e) => { const vus = Math.max(1, Number(e.target.value)); set({ vus, ...(cfg.preset && cfg.preset !== 'custom' ? { stages: (PRESETS as any)[cfg.preset](vus) } : {}) }); }} /></label>
            </div>
            <table><thead><tr><th>Durasi (detik)</th><th>Target VU</th><th /></tr></thead><tbody>
              {cfg.stages.map((s: any, i: number) => (
                <tr key={i}>
                  <td><input aria-label={`Durasi stage ${i + 1}`} type="number" min={1} value={s.duration} onChange={(e) => set({ preset: 'custom', stages: cfg.stages.map((x: any, j: number) => (j === i ? { ...x, duration: Number(e.target.value) } : x)) })} /></td>
                  <td><input aria-label={`Target VU stage ${i + 1}`} type="number" min={0} value={s.target} onChange={(e) => set({ preset: 'custom', stages: cfg.stages.map((x: any, j: number) => (j === i ? { ...x, target: Number(e.target.value) } : x)) })} /></td>
                  <td><button type="button" className="ghost sm" aria-label={`Hapus stage ${i + 1}`} onClick={() => set({ preset: 'custom', stages: cfg.stages.filter((_: any, j: number) => j !== i) })}>✕</button></td>
                </tr>
              ))}
            </tbody></table>
            <button type="button" className="sm" style={{ justifySelf: 'start' }} onClick={() => set({ preset: 'custom', stages: [...cfg.stages, { duration: 30, target: cfg.vus ?? 10 }] })}>Tambah stage</button>
            {/* k6 menaikkan VU linear di tiap stage, jadi garis lurus antar titik = bentuk beban sebenarnya. */}
            <LineChart label="Pratinjau jumlah VU sepanjang test" xFmt={(v) => `${v}s`} points={cfg.stages.reduce((pts: any[], st: any) => [...pts, { x: pts[pts.length - 1].x + (Number(st.duration) || 0), y: Number(st.target) || 0 }], [{ x: 0, y: 0 }])} />
            <p className={overLimit ? 'err' : 'muted'}>Total {total} detik, puncak {peak} VU · batas role {role.name}: {role.max_vus} VU, {role.max_duration_s} detik</p>
            <div className="grid g3">
              <label className="f"><span>p95 &lt; (ms)</span><input type="number" min={1} value={cfg.thresholds?.p95 ?? ''} onChange={(e) => set({ thresholds: { ...cfg.thresholds, p95: e.target.value ? Number(e.target.value) : undefined } })} /></label>
              <label className="f"><span>Error rate &lt; (%)</span><input type="number" min={0} step="0.1" value={cfg.thresholds?.errorRate ?? ''} onChange={(e) => set({ thresholds: { ...cfg.thresholds, errorRate: e.target.value === '' ? undefined : Number(e.target.value) } })} /></label>
              <label className="f"><span>Jeda per iterasi (dtk)</span><input type="number" min={0} step="0.5" value={cfg.sleep ?? 1} onChange={(e) => set({ sleep: Number(e.target.value) })} /></label>
            </div>
          </fieldset>

          <section className="card stack">
            <div className="row"><h2 className="sec-title"><span className="num">3</span>Hasil {run ? '' : 'real-time'}</h2><span className="spacer" />{run && <><Status s={run.status} /><Link className="btn sm" href={`/history/${run.id}`}>Detail</Link></>}</div>
            {!job?.run_id ? <p className="muted">Grafik muncul di sini setiap 5 detik setelah test berjalan.</p> : <>
              <div className="grid g4">
                <div className="stat"><div className="v">{last?.vus ?? '–'}</div><div className="k">VU aktif</div></div>
                <div className="stat"><div className="v">{last?.rps != null ? last.rps.toFixed(1) : '–'}</div><div className="k">RPS</div></div>
                <div className="stat"><div className="v">{last?.p95 != null ? Math.round(last.p95) : '–'}</div><div className="k">p95 (ms)</div></div>
                <div className="stat"><div className="v">{last?.error_rate != null ? (last.error_rate * 100).toFixed(1) + '%' : '–'}</div><div className="k">Error rate</div></div>
              </div>
              <div><strong>Berapa latensi p95 dari waktu ke waktu? (ms)</strong><LineChart label="Latensi p95 per 5 detik" points={metrics.map((m) => ({ x: m.t, y: m.p95 }))} /></div>
              <div><strong>Berapa request per detik yang dilayani?</strong><LineChart label="Request per detik" yFmt={(v) => v.toFixed(v < 10 ? 1 : 0)} points={metrics.map((m) => ({ x: m.t, y: m.rps }))} /></div>
              {run?.summary?.p95 != null && <p className="muted">Ringkasan akhir: p50 {Math.round(run.summary.p50)} ms · p90 {Math.round(run.summary.p90)} ms · p95 {Math.round(run.summary.p95)} ms · p99 {run.summary.p99 != null ? Math.round(run.summary.p99) + ' ms' : '–'} · {run.summary.requests} request · error {(run.summary.error_rate * 100).toFixed(2)}%</p>}
            </>}
          </section>
        </div>
      </div>
    </main>
  );
}
