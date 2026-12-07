'use client';
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useParams } from 'next/navigation';
import { FRAMEWORKS, STEP_TYPES, PAGE_LEVEL, describeStep, pickLocator, envRef, generateScript, exportProject, exportLocators, isWeak, locatorLabel, slug } from '@qatalyst/core';
import { supabase } from '@/lib/supabase/client';
import { useApp } from '@/components/Shell';
import { bugi } from '@/components/Bugi';
import { Status, download, downloadZip, logActivity, Loading } from '@/components/ui';
import { openAgentDialog } from '@/components/AgentDialog';
import { Icon } from '@/components/icons';

const ASSERTS = ['assertText', 'assertVisible', 'assertEnabled', 'assertValue', 'assertCount', 'assertUrl', 'assertTitle'];
const VERB: Record<string, [string, string]> = {
  goto: ['Buka', 'nav'], switchTab: ['Tab', 'nav'], click: ['Klik', 'act'], hover: ['Hover', 'act'], check: ['Centang', 'act'], uncheck: ['Lepas', 'act'],
  fill: ['Isi', 'input'], press: ['Tekan', 'input'], select: ['Pilih', 'input'], upload: ['Upload', 'input'], download: ['Unduh', 'nav'],
};
// Target yang dibaca manusia: nama aksesibel/teks dulu, locator mentah tampil kecil di bawahnya.
function target(s: any) {
  if (PAGE_LEVEL.has(s.type)) return describeStep(s);
  const l = pickLocator(s);
  const name = l?.name ?? (['text', 'label', 'placeholder', 'testid'].includes(l?.kind) ? l.value : null);
  const t = name ? `"${name}"` : locatorLabel(l);
  if (s.value == null || s.value === '' || ['click', 'check', 'uncheck', 'hover', 'assertVisible', 'assertEnabled'].includes(s.type)) return t;
  return `${t} → ${envRef(s.value) ? `\${${envRef(s.value)}}` : `"${s.value}"`}`;
}
const EXT: Record<string, string> = { 'playwright-ts': 'spec.ts', 'cypress-js': 'cy.js', 'selenium-py': 'py' };

export default function RecorderPage() {
  const { id } = useParams<{ id: string }>();
  const { profile, agent, environment, can } = useApp();
  const sb = supabase();
  const [rec, setRec] = useState<any>(null);
  const [steps, setSteps] = useState<any[]>([]);
  const [selId, setSelId] = useState<string | null>(null);
  const [job, setJob] = useState<any>(null);
  const [err, setErr] = useState('');
  const [copied, setCopied] = useState(false);
  const warned = useRef(new Set<string>());

  const sort = (xs: any[]) => [...xs].sort((a, b) => a.idx - b.idx);

  useEffect(() => {
    (async () => {
      const [{ data: r, error }, { data: st }, { data: jobs }] = await Promise.all([
        sb.from('recordings').select('*').eq('id', id).single(),
        sb.from('steps').select('*').eq('recording_id', id).order('idx'),
        sb.from('jobs').select('*').eq('payload->>recording_id', id).order('created_at', { ascending: false }).limit(1),
      ]);
      if (error) return setErr(error.message);
      setRec(r); setSteps(st ?? []);
      (st ?? []).forEach((s) => warned.current.add(s.id));
      setJob(jobs?.[0] ?? null);
    })();
    const ch = sb.channel(`rec-${id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'steps', filter: `recording_id=eq.${id}` }, (p: any) => {
        if (p.eventType === 'DELETE') return setSteps((xs) => xs.filter((s) => s.id !== p.old.id));
        setSteps((xs) => sort([...xs.filter((s) => s.id !== p.new.id), p.new]));
        if (p.eventType === 'INSERT') setSelId(p.new.id);
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'jobs', filter: `user_id=eq.${profile.id}` }, (p: any) => {
        setJob((j: any) => (j && j.id === p.new.id ? p.new : j));
      })
      .subscribe();
    return () => { sb.removeChannel(ch); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  // Bugi memperingatkan locator rapuh pada langkah baru.
  useEffect(() => {
    for (const [i, s] of steps.entries()) {
      if (warned.current.has(s.id)) continue;
      warned.current.add(s.id);
      if (isWeak(s)) bugi('idle', `Locator langkah ${i + 1} rapuh (${locatorLabel(s.locators?.[s.sel ?? 0])}). Coba tambahkan data-testid di aplikasi.`);
    }
  }, [steps]);

  // Reaksi Bugi saat replay selesai.
  const lastStatus = useRef<string>('');
  useEffect(() => {
    if (!job || job.status === lastStatus.current) return;
    const prev = lastStatus.current;
    lastStatus.current = job.status;
    if (!prev) return;
    if (job.type === 'replay' && job.status === 'done' && job.run_id) {
      sb.from('runs').select('status').eq('id', job.run_id).single().then(({ data }) => {
        if (data?.status === 'passed') bugi('happy', 'Replay lulus! Script siap diekspor.', { label: 'Lihat hasil', href: `/history/${job.run_id}` });
        else bugi('panic', 'Replay gagal. Cek langkah yang merah.', { label: 'Lihat penyebab', href: `/history/${job.run_id}` });
      });
    }
    if (job.status === 'failed') bugi('panic', `Job gagal: ${job.error ?? 'lihat log Agent'}`);
    if (job.type === 'record' && job.status === 'done') bugi('idle', 'Rekaman berhenti. Tinjau langkah, lalu ekspor.');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [job?.status]);

  const framework = rec?.framework ?? 'playwright-ts';
  const gen = useMemo(() => (rec ? generateScript(framework, rec.name, steps) : { code: '', warnings: [] }), [rec, framework, steps]);
  const sel = steps.find((s) => s.id === selId) ?? null;
  const active = job && ['queued', 'running', 'stopping'].includes(job.status);
  const recording = active && job.type === 'record';

  async function queue(type: 'record' | 'replay') {
    setErr('');
    const payload = type === 'record' ? { recording_id: id, start_url: rec.start_url } : { recording_id: id, environment: environment?.name ?? null };
    const { data, error } = await sb.from('jobs').insert({ type, payload }).select().single();
    if (error) return setErr(error.message);
    setJob(data);
    lastStatus.current = data.status;
    await logActivity(type === 'record' ? 'start_record' : 'run_test', { recording_id: id, name: rec.name });
    if (type === 'record') bugi('recording', 'Merekam di laptop. Jangan lupa assertion: Alt + klik elemen yang ingin dicek.');
  }
  const stop = async () => { await sb.from('jobs').update({ status: job.status === 'queued' ? 'cancelled' : 'stopping' }).eq('id', job.id); };

  async function update(s: any, patch: any) {
    setSteps((xs) => xs.map((x) => (x.id === s.id ? { ...x, ...patch } : x)));
    const { error } = await sb.from('steps').update(patch).eq('id', s.id);
    if (error) setErr(error.message);
  }
  async function remove(s: any) {
    setSteps((xs) => xs.filter((x) => x.id !== s.id));
    const { error } = await sb.from('steps').delete().eq('id', s.id);
    if (error) setErr(error.message);
  }
  async function move(s: any, dir: -1 | 1) {
    const i = steps.findIndex((x) => x.id === s.id), j = i + dir;
    if (j < 0 || j >= steps.length) return;
    const o = steps[j];
    setSteps((xs) => sort(xs.map((x) => (x.id === s.id ? { ...x, idx: o.idx } : x.id === o.id ? { ...x, idx: s.idx } : x))));
    await Promise.all([sb.from('steps').update({ idx: o.idx }).eq('id', s.id), sb.from('steps').update({ idx: s.idx }).eq('id', o.id)]);
  }
  async function addAssertion() {
    const i = sel ? steps.indexOf(sel) : steps.length - 1;
    const base = steps[i], next = steps[i + 1];
    const idx = base ? (next ? (base.idx + next.idx) / 2 : base.idx + 1) : 1;
    const elementStep = sel && !PAGE_LEVEL.has(sel.type);
    const { data, error } = await sb.from('steps').insert({
      recording_id: id, idx, type: elementStep ? 'assertVisible' : 'assertUrl',
      locators: elementStep ? sel.locators : [], sel: elementStep ? sel.sel : 0, value: elementStep ? null : rec.start_url,
    }).select().single();
    if (error) return setErr(error.message);
    setSteps((xs) => sort([...xs.filter((x) => x.id !== data.id), data]));
    setSelId(data.id);
  }

  function onKey(e: React.KeyboardEvent) {
    if (!steps.length) return;
    const i = sel ? steps.indexOf(sel) : -1;
    if (e.key === 'ArrowDown') { e.preventDefault(); setSelId(steps[Math.min(i + 1, steps.length - 1)].id); }
    if (e.key === 'ArrowUp') { e.preventDefault(); setSelId(steps[Math.max(i - 1, 0)].id); }
    if (e.key === 'Delete' && sel && can('recorder', 'edit')) remove(sel);
  }

  async function exportAs(kind: 'zip' | 'script' | 'locators') {
    const name = slug(rec.name);
    if (kind === 'zip') downloadZip(`qatalyst-${name}`, exportProject(framework, rec.name, steps));
    if (kind === 'script') download(`${name}.${EXT[framework]}`, gen.code);
    if (kind === 'locators') download(`${name}-locators.json`, JSON.stringify(exportLocators(steps), null, 2), 'application/json');
    await logActivity('export', { recording_id: id, framework, kind });
  }

  if (err && !rec) return <main className="page"><div className="notice bad err">{err}</div></main>;
  if (!rec) return <main className="page"><Loading what="rekaman" /></main>;
  const editable = can('recorder', 'edit');

  const editor = sel && (
    <fieldset className="step-editor" disabled={!editable} aria-label={`Ubah langkah ${steps.indexOf(sel) + 1}`}>
      <div className="grid g2">
        <label className="f"><span>Tipe</span>
          <select value={sel.type} onChange={(e) => update(sel, { type: e.target.value })}>{STEP_TYPES.map((t: string) => <option key={t}>{t}</option>)}</select>
        </label>
        {!['click', 'check', 'uncheck', 'hover', 'assertVisible', 'assertEnabled'].includes(sel.type) && (
          <label className="f"><span>Nilai{sel.meta?.masked && ' (rahasia, dari .env)'}</span>
            <input key={sel.id + sel.type} className="mono" defaultValue={sel.value ?? ''} onBlur={(e) => e.target.value !== (sel.value ?? '') && update(sel, { value: e.target.value })} />
          </label>
        )}
      </div>
      {!PAGE_LEVEL.has(sel.type) && (
        <div className="stack" style={{ gap: 2 }}>
          <span className="muted" style={{ fontSize: 12.5 }}>Locator, urut dari yang paling stabil</span>
          {(sel.locators ?? []).map((l: any, i: number) => (
            <label key={i} className="loc-opt">
              <input type="radio" name={`loc-${sel.id}`} checked={(sel.sel ?? 0) === i} onChange={() => update(sel, { sel: i })} />
              <span className="mono">{locatorLabel(l)}</span>
              <span className={`score ${l.score >= 80 ? 'good' : l.score >= 60 ? 'mid' : 'weak'}`}>skor {l.score}</span>
            </label>
          ))}
          <label className="f" style={{ marginTop: 6 }}><span>Tambah locator CSS (Enter)</span>
            <input className="mono" placeholder='[data-testid="submit"]' onKeyDown={(e) => {
              const v = (e.target as HTMLInputElement).value.trim();
              if (e.key === 'Enter' && v) { update(sel, { locators: [{ kind: 'css', value: v, score: 75 }, ...(sel.locators ?? [])], sel: 0 }); (e.target as HTMLInputElement).value = ''; }
            }} />
          </label>
        </div>
      )}
      {sel.type === 'download' && sel.meta?.size != null && <p className="muted">Ukuran saat direkam: {sel.meta.size} byte · tipe {sel.meta.ext || '–'}</p>}
    </fieldset>
  );

  return (
    <main className="page">
      <div className="page-head">
        <div><p className="muted"><Link href="/recorder">Web Recorder</Link> /</p><h1>{rec.name}</h1><p className="muted mono">{rec.start_url}</p></div>
      </div>
      {err && <div className="notice bad err" role="alert">{err}</div>}

      <div className={`rec-bar ${recording ? 'live' : ''}`}>
        {recording ? <>
          <span className="live-dot" aria-hidden="true" />
          <span className="grow"><strong>Sedang merekam di laptop.</strong> <span className="muted">Klik dan ketik di Chromium; <kbd>Alt</kbd> + klik untuk assertion.</span></span>
          <button className="danger" onClick={stop}><Icon name="stop" size={16} />Stop rekam</button>
        </> : !agent.online ? <>
          <span className="grow">Agent belum tersambung. Rekam dan replay berjalan di laptop Anda lewat QAtalyst Agent.</span>
          <button className="primary" onClick={openAgentDialog}><Icon name="plug" size={16} />Hubungkan Agent</button>
        </> : <>
          <button className="primary" disabled={active || !can('recorder', 'execute')} onClick={() => queue('record')}><Icon name="record" size={16} />{steps.length ? 'Lanjut rekam' : 'Mulai rekam'}</button>
          <button disabled={active || !steps.length || !can('recorder', 'execute')} onClick={() => queue('replay')}><Icon name="play" size={16} />Replay</button>
          <span className="grow muted">{environment ? `Environment: ${environment.name}` : 'Tanpa environment'}</span>
        </>}
        {job && <Status s={job.status} />}
        {job?.run_id && job.type === 'replay' && <Link className="btn" href={`/history/${job.run_id}`}>Hasil replay</Link>}
      </div>

      <div className="rec2">
        <section className="card stack">
          <div className="row"><h2 style={{ margin: 0 }}>Langkah <span className="muted">({steps.length})</span></h2><span className="spacer" />{editable && <button className="sm" onClick={addAssertion}><Icon name="plus" size={14} />Assertion</button>}</div>
          {steps.length === 0 ? <p className="muted">Belum ada langkah. Klik Mulai rekam; setiap klik dan ketikan di Chromium muncul di sini secara langsung.</p> : (
            <ol className="steps" aria-label="Langkah rekaman (panah atas/bawah untuk berpindah)" onKeyDown={onKey} style={{ listStyle: 'none', margin: 0, padding: 0, maxHeight: 'none' }}>
              {steps.map((s, i) => {
                const [verb, kind] = ASSERTS.includes(s.type) ? ['Cek', 'assert'] : VERB[s.type] ?? [s.type, 'act'];
                const open = s.id === selId;
                return (
                  <li key={s.id}>
                    <div className="step2" role="button" tabIndex={0} aria-expanded={open} aria-selected={open}
                      onClick={() => setSelId(open ? null : s.id)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSelId(open ? null : s.id); } }}>
                      <span className="n">{i + 1}</span>
                      <span className={`chip ${kind}`}>{verb}</span>
                      <span className="main">
                        <span style={{ wordBreak: 'break-word' }}>{target(s)}</span>
                        {!PAGE_LEVEL.has(s.type) && <span className="loc">{locatorLabel(pickLocator(s))}{isWeak(s) && <span className="warn"> · locator rapuh</span>}</span>}
                      </span>
                      {editable && <span className="acts">
                        <button className="ghost" aria-label={`Naikkan langkah ${i + 1}`} onClick={(e) => { e.stopPropagation(); move(s, -1); }}><Icon name="up" size={14} /></button>
                        <button className="ghost" aria-label={`Turunkan langkah ${i + 1}`} onClick={(e) => { e.stopPropagation(); move(s, 1); }}><Icon name="down" size={14} /></button>
                        <button className="ghost danger" aria-label={`Hapus langkah ${i + 1}`} onClick={(e) => { e.stopPropagation(); remove(s); }}><Icon name="x" size={14} /></button>
                      </span>}
                    </div>
                    {open && editor}
                  </li>
                );
              })}
            </ol>
          )}
        </section>

        <section className="card stack" style={{ position: 'sticky', top: 136 }}>
          <div className="row">
            <h2 style={{ margin: 0 }}>Script</h2>
            <select aria-label="Framework" value={framework} style={{ width: 'auto' }} onChange={async (e) => { setRec({ ...rec, framework: e.target.value }); await sb.from('recordings').update({ framework: e.target.value }).eq('id', id); }}>
              {Object.entries(FRAMEWORKS).map(([k, v]) => <option key={k} value={k}>{v as string}</option>)}
            </select>
            <span className="spacer" />
            <button className="sm" onClick={async () => { await navigator.clipboard.writeText(gen.code); setCopied(true); setTimeout(() => setCopied(false), 1500); }}><Icon name={copied ? 'check' : 'copy'} size={14} />{copied ? 'Tersalin' : 'Salin'}</button>
          </div>
          {gen.warnings.length > 0 && <div className="notice"><strong className="warn">Perlu perhatian manual</strong><ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>{gen.warnings.map((w: any, i: number) => <li key={i}>Langkah {w.step + 1}: {w.msg}</li>)}</ul></div>}
          <pre className="code" tabIndex={0} aria-label="Kode hasil generate" style={{ maxHeight: '60vh' }}>{gen.code}</pre>
          {can('recorder', 'export') && <div className="row">
            <button className="primary sm" disabled={!steps.length} onClick={() => exportAs('zip')}>Unduh ZIP proyek</button>
            <button className="sm" disabled={!steps.length} onClick={() => exportAs('script')}>Script saja</button>
            <button className="sm" disabled={!steps.length} onClick={() => exportAs('locators')}>Locator JSON</button>
          </div>}
        </section>
      </div>
    </main>
  );
}
