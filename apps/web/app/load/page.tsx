'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { PRESETS, emptyRequest, importRequests, k6Script, jmeterPlan, totalDuration, maxVus, parseK6Summary, parseLoadText, loadText, runLimits } from '@qatalyst/core';
import { supabase } from '@/lib/supabase/client';
import { Icon } from '@/components/icons';
import { Figure } from '@/components/Motion';
import { copyText, download, toast } from '@/components/ui';
import './load.css';

// Dua cara menjalankan: dari server QAtalyst (akun saja, dibatasi 50 VU / 2 menit, lihat api/load/run) atau k6 di komputer pengguna.
const KEY = 'qat_load';
const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'];
const PRESET_INFO: Record<string, string> = {
  smoke: 'Cek skrip jalan: 30 detik, paling banyak 2 VU.',
  load: 'Beban normal: naik ke VU dasar, tahan 3 menit, turun.',
  stress: 'Naik bertahap sampai 3× VU dasar untuk mencari titik jenuh.',
  spike: 'Lonjakan mendadak ke 5× VU dasar.',
  soak: 'Tahan VU dasar selama 1 jam untuk mencari kebocoran memori.',
  custom: 'Atur sendiri durasi dan target VU tiap tahap.',
};
// Contoh siap ubah untuk mode teks. Kalimat beban sengaja dibuat seperti bahasa sehari-hari karena parser memang menerima bentuk itu.
const TEMPLATES: { name: string; text: string }[] = [
  { name: 'Satu halaman', text: `# Ganti URL-nya, lalu atur jumlah user dan lamanya.
GET https://staging.contoh.id/

10 user selama 1 menit
p95 < 800ms, gagal < 1%
` },
  { name: 'API dengan login', text: `# Login, simpan token dari respons, lalu pakai di request berikutnya.
POST https://staging.contoh.id/api/login
Content-Type: application/json
ambil token = data.token

{"email": "qa@contoh.id", "password": "{{env.PASSWORD}}"}

GET https://staging.contoh.id/api/profil
bearer {{token}}

20 user selama 2 menit
p95 < 500ms, gagal < 1%
jeda 1s
` },
  { name: 'Jumlah iterasi tetap', text: `# 5 user berbagi 200 putaran; test selesai begitu 200 putaran tercapai.
GET https://staging.contoh.id/api/produk?page=1

5 user, iterasi 200
p95 < 500ms
` },
  { name: 'Pola stress', text: `# Pola bawaan: smoke, load, stress, spike, soak. Angka user = VU dasar.
GET https://staging.contoh.id/api/produk

pola stress, 10 user
p95 < 1000ms, gagal < 5%
` },
];
const CHEATS: [string, string][] = [
  ['GET https://…', 'mulai request baru (URL saja juga boleh)'],
  ['Nama: nilai', 'header'],
  ['bearer {{token}}', 'auth Bearer; basic user:{{env.PASS}} untuk Basic'],
  ['ambil token = data.token', 'simpan nilai dari respons JSON'],
  ['{"a": 1}', 'baris lain di bawah request = body'],
  ['20 user selama 2 menit', 'beban tetap; naik 30s untuk lama pemanasan'],
  ['5 user, iterasi 200', 'jumlah putaran tetap'],
  ['pola load, 10 user', 'pola bawaan: smoke, load, stress, spike, soak'],
  ['tahap 30s 10', 'tahap sendiri, satu baris per tahap'],
  ['p95 < 500ms, gagal < 1%', 'batas lulus'],
  ['jeda 1s', 'jeda antar putaran tiap user'],
  ['# catatan', 'diabaikan'],
];
const loadSentence = (c: any) => c.iterations
  ? `${c.vus} VU menjalankan total ${c.iterations} iterasi`
  : `${c.preset && c.preset !== 'custom' ? `Pola ${c.preset}` : `${c.stages.length} tahap`}: ${dur(totalDuration(c.stages))}, puncak ${maxVus(c.stages)} VU`;

const fresh = () => ({ requests: [{ ...emptyRequest(), name: 'Halaman utama' }], preset: 'smoke', vus: 10, stages: PRESETS.smoke(10), thresholds: { p95: 500, errorRate: 1 }, sleep: 1 });

// Header/query/extract diedit sebagai teks per baris: "Nama: nilai", "kunci=nilai", "var = json.path".
const toText = (o: Record<string, string> = {}, sep: string) => Object.entries(o).map(([k, v]) => `${k}${sep === ':' ? ': ' : sep}${v}`).join('\n');
const fromText = (t: string, sep: string) => Object.fromEntries(t.split('\n').map((l) => { const i = l.indexOf(sep); return i > 0 ? [l.slice(0, i).trim(), l.slice(i + sep.length).trim()] : null; }).filter(Boolean) as [string, string][]);
const urlOk = (u: string) => { try { return /^https?:$/.test(new URL(u.replace(/\{\{[^}]*\}\}/g, 'x')).protocol); } catch { return false; } };
const dur = (s: number) => (s >= 3600 ? `${Math.floor(s / 3600)} jam ${Math.round((s % 3600) / 60)} menit` : s >= 60 ? `${Math.floor(s / 60)} menit${s % 60 ? ` ${s % 60} detik` : ''}` : `${s} detik`);
const ms = (v: number | null) => (v == null ? '–' : `${Math.round(v)} ms`);

const pad = (v: unknown, n: number) => String(v ?? '–').padStart(n);
const nice = (m: number) => { if (!(m > 0)) return 1; const p = 10 ** Math.floor(Math.log10(m)), n = m / p; return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p; };
const fmtN = (v: number) => (v >= 100 ? Math.round(v).toLocaleString('id-ID') : String(Math.round(v * 10) / 10).replace('.', ','));

// Grafik garis satu seri per detik. Judul menamai serinya, jadi tidak perlu legenda; arahkan kursor untuk nilai tiap detik.
function Chart({ title, rows, y, unit, limit }: { title: string; rows: any[]; y: (r: any) => number | null; unit: string; limit?: number }) {
  const [hi, setHi] = useState<number | null>(null);
  const pts = rows.map((r) => ({ x: r.t as number, v: y(r) }));
  const vals = pts.map((p) => p.v).filter((v): v is number => v != null);
  if (!vals.length) return null;
  const W = 360, H = 170, L = 48, R = 8, T = 10, B = 24;
  const xmax = Math.max(1, pts[pts.length - 1].x), ymax = nice(Math.max(...vals, limit ?? 0));
  const X = (x: number) => L + (x / xmax) * (W - L - R), Y = (v: number) => T + (1 - v / ymax) * (H - T - B);
  let d = '', pen = false;
  for (const p of pts) { if (p.v == null) { pen = false; continue; } d += `${pen ? 'L' : 'M'}${X(p.x).toFixed(1)} ${Y(p.v).toFixed(1)}`; pen = true; }
  const h = hi != null && pts[hi].v != null ? pts[hi] : null;
  return (
    <figure className="lt-chart">
      <figcaption>{title}</figcaption>
      <div className="lt-chart-box">
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${title}. Tertinggi ${fmtN(Math.max(...vals))} ${unit}. Rincian ada di tabel per detik.`}
          onPointerMove={(e) => { const b = e.currentTarget.getBoundingClientRect(), x = ((e.clientX - b.left) / b.width) * W; let best = 0; pts.forEach((p, i) => { if (Math.abs(X(p.x) - x) < Math.abs(X(pts[best].x) - x)) best = i; }); setHi(best); }}
          onPointerLeave={() => setHi(null)}>
          {[0, 0.5, 1].map((f) => <g key={f}><line x1={L} x2={W - R} y1={Y(ymax * f)} y2={Y(ymax * f)} className="lt-grid-l" /><text x={L - 8} y={Y(ymax * f) + 4} textAnchor="end">{fmtN(ymax * f)}</text></g>)}
          <text x={L} y={H - 8}>0 dtk</text><text x={W - R} y={H - 8} textAnchor="end">{xmax} dtk</text>
          {limit != null && <><line x1={L} x2={W - R} y1={Y(limit)} y2={Y(limit)} className="lt-limit" /><text x={W - R} y={Y(limit) - 4} textAnchor="end" className="lt-limit-t">batas {fmtN(limit)}</text></>}
          <path d={d} className="lt-line" />
          {h && <><line x1={X(h.x)} x2={X(h.x)} y1={T} y2={H - B} className="lt-cross" /><circle cx={X(h.x)} cy={Y(h.v!)} r={5} className="lt-dot" /></>}
        </svg>
        {h && <div className="lt-tip" style={{ left: `${(X(h.x) / W) * 100}%` }}>detik {h.x}<b>{fmtN(h.v!)} {unit}</b></div>}
      </div>
    </figure>
  );
}

function TextMap({ label, value, sep, placeholder, onChange }: { label: string; value: Record<string, string>; sep: string; placeholder: string; onChange: (v: Record<string, string>) => void }) {
  const [text, setText] = useState(toText(value, sep));
  return <label className="f">{label}<textarea className="mono" rows={3} value={text} placeholder={placeholder} onChange={(e) => { setText(e.target.value); onChange(fromText(e.target.value, sep)); }} /></label>;
}

export default function LoadTest() {
  const [cfg, setCfg] = useState<any>(null);
  const [open, setOpen] = useState(0);
  const [imp, setImp] = useState('');
  const [out, setOut] = useState<'k6' | 'jmx'>('k6');
  const [res, setRes] = useState<any>(null);
  const [resErr, setResErr] = useState('');
  const [mode, setMode] = useState<'teks' | 'form'>('teks');
  const [text, setText] = useState('');
  const formEdited = useRef(false);
  const [authed, setAuthed] = useState<boolean | null>(null);
  const [env, setEnv] = useState<Record<string, string>>({});
  const [running, setRunning] = useState(false);
  const [term, setTerm] = useState<string[]>([]);
  const [prog, setProg] = useState(0);
  const runAc = useRef<AbortController | null>(null);
  const termRef = useRef<HTMLPreElement>(null);
  useEffect(() => { supabase().auth.getUser().then(({ data }) => setAuthed(!!data.user)).catch(() => setAuthed(false)); }, []);
  useEffect(() => { const t = termRef.current; if (t) t.scrollTop = t.scrollHeight; }, [term]);
  const ta = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    let c;
    try { c = JSON.parse(localStorage.getItem(KEY) ?? '') ?? fresh(); } catch { c = fresh(); }
    setCfg(c);
    setText(localStorage.getItem(KEY + '_text') ?? loadText(c));
    if (localStorage.getItem(KEY + '_mode') === 'form') setMode('form');
  }, []);
  useEffect(() => { if (cfg) localStorage.setItem(KEY, JSON.stringify(cfg)); }, [cfg]);
  useEffect(() => { if (cfg) { localStorage.setItem(KEY + '_text', text); localStorage.setItem(KEY + '_mode', mode); } }, [text, mode, cfg]);
  if (!cfg) return <main className="wrap page"><div className="page-head"><h1>Load test</h1></div></main>;

  // Edit di form menandai teks perlu dibuat ulang saat kembali ke mode teks; edit di teks langsung mengganti cfg kalau valid.
  const set = (patch: any) => { formEdited.current = true; setCfg((c: any) => ({ ...c, ...patch })); };
  const parsed = parseLoadText(text);
  function writeText(t: string) {
    setText(t);
    const r = parseLoadText(t);
    if (r.cfg && !r.errors.length) setCfg(r.cfg);
  }
  function switchMode(m: 'teks' | 'form') {
    if (m === 'teks' && formEdited.current) { setText(loadText(cfg)); formEdited.current = false; }
    setMode(m);
  }
  function applyTemplate(t: string) {
    const prev = text;
    writeText(t);
    toast('Contoh dipasang. Ganti URL dan angkanya langsung di teks.', 'Urungkan', () => writeText(prev));
  }
  function goLine(n: number) {
    const el = ta.current;
    if (!el || n < 1) return;
    const lines = el.value.split('\n');
    const start = lines.slice(0, n - 1).reduce((a, l) => a + l.length + 1, 0);
    el.focus();
    el.setSelectionRange(start, start + (lines[n - 1] ?? '').length);
  }
  const setReq = (i: number, patch: any) => set({ requests: cfg.requests.map((r: any, j: number) => (j === i ? { ...r, ...patch } : r)) });
  const setStage = (i: number, patch: any) => set({ preset: 'custom', stages: cfg.stages.map((s: any, j: number) => (j === i ? { ...s, ...patch } : s)) });
  const pickPreset = (p: string, vus = cfg.vus) => set(p === 'custom' ? { preset: p, iterations: undefined, stages: cfg.stages.length ? cfg.stages : PRESETS.smoke(vus) } : { preset: p, vus, iterations: undefined, stages: PRESETS[p](vus) });
  const total = totalDuration(cfg.stages), peak = maxVus(cfg.stages);
  const bad = cfg.requests.map((r: any, i: number) => (urlOk(r.url) ? -1 : i)).filter((i: number) => i >= 0);
  const script = out === 'k6' ? k6Script(cfg) : jmeterPlan(cfg);
  const file = out === 'k6' ? 'qatalyst.k6.js' : 'qatalyst.jmx';
  const cmd = out === 'k6' ? `k6 run --summary-export=hasil.json ${file}` : `jmeter -n -t ${file} -l hasil.jtl`;

  function doImport(text: string) {
    try {
      const { source, requests } = importRequests(text);
      if (!requests.length) throw new Error(`Tidak ada request di ${source}.`);
      const keep = cfg.requests.filter((r: any) => urlOk(r.url));
      set({ requests: [...keep, ...requests] });
      setOpen(keep.length); setImp('');
      toast(`${requests.length} request diimpor dari ${source}.`);
    } catch (e: any) { toast(e.message); }
  }
  const limitErrs: string[] = runLimits(cfg);
  const envNames: string[] = [...new Set([...JSON.stringify(cfg.requests).matchAll(/\{\{\s*env\.([\w.-]+)\s*\}\}/g)].map((m) => m[1]))];
  const textBad = mode === 'teks' && parsed.errors.length > 0;
  async function runHere() {
    const c = cfg, ac = new AbortController(), ticks: any[] = [];
    runAc.current = ac;
    const total = c.iterations ? 0 : totalDuration(c.stages);
    const add = (l: string) => setTerm((t) => [...t.slice(-400), l]);
    setTerm([`$ qatalyst run: ${c.requests.length} request, ${loadSentence(c)}`, '  menyiapkan…']);
    setRunning(true); setProg(0); setRes(null); setResErr('');
    try {
      const r = await fetch('/api/load/run', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ cfg: c, env }), signal: ac.signal });
      if (!r.ok || !r.body) { const j = await r.json().catch(() => ({})); add(`  ✗ ${j.error ?? `Server menjawab ${r.status}.`}`); return; }
      const rd = r.body.getReader(), dec = new TextDecoder();
      let buf = '';
      for (;;) {
        const { value, done } = await rd.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let i;
        while ((i = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, i); buf = buf.slice(i + 1);
          if (!line) continue;
          const m = JSON.parse(line);
          if (m.type === 'start') { add(`  target: ${m.hosts.join(', ')}`); add('  detik   VU   request   p95 (ms)   gagal   iterasi'); }
          if (m.type === 'tick') {
            ticks.push(m);
            add(`  ${pad(m.t, 5)}  ${pad(m.vus, 3)}  ${pad(m.reqs, 8)}  ${pad(m.p95 == null ? '–' : Math.round(m.p95), 9)}  ${pad(m.fails, 6)}  ${pad(m.iterations, 7)}`);
            setProg(total ? Math.min(1, m.t / total) : Math.min(1, m.iterations / c.iterations));
          }
          if (m.type === 'error') add(`  ✗ ${m.msg}`);
          if (m.type === 'done') {
            const rep = m.report, s = rep.summary;
            add('');
            add(`  selesai dalam ${dur(Math.round(rep.duration_ms / 1000))}: ${s.requests} request (${fmtN(s.rps)}/detik), ${s.iterations} iterasi, gagal ${(s.error_rate * 100).toFixed(2)}%`);
            add(`  waktu respons: median ${ms(s.p50)}, p95 ${ms(s.p95)}, p99 ${ms(s.p99)}`);
            for (const e of rep.errors) add(`  ! ${e.count}× ${e.msg}`);
            for (const k of rep.cases) add(`  ${k.status === 'failed' ? '✗ dilanggar' : '✓ lulus    '}  ${k.name}`);
            if (!rep.cases.length) add('  tidak ada batas lulus yang dipasang');
            setProg(1); setRes(rep);
            toast('Run selesai. Laporannya ada di bagian 5.');
          }
        }
      }
    } catch (e: any) {
      if (e?.name !== 'AbortError') add(`  ✗ ${e?.message ?? e}`);
      else {
        add('  dihentikan.');
        if (ticks.length) {
          const n = ticks.reduce((a, t) => a + t.reqs, 0), f = ticks.reduce((a, t) => a + t.fails, 0);
          setRes({ kind: 'load', format: 'QAtalyst', partial: true, status: 'stopped', cases: [], duration_ms: ticks.length * 1000, timeline: ticks, requests: [], errors: [],
            summary: { requests: n, rps: n / ticks.length, p50: null, p90: null, p95: null, p99: null, error_rate: n ? f / n : 0, vus_max: Math.max(...ticks.map((t) => t.vus)), iterations: ticks[ticks.length - 1].iterations } });
        }
      }
    } finally { setRunning(false); runAc.current = null; }
  }

  function readResult(text: string) {
    try { setRes(parseK6Summary(JSON.parse(text))); setResErr(''); }
    catch { setRes(null); setResErr('Bukan file ringkasan k6. Pakai hasil.json dari perintah di atas (opsi --summary-export).'); }
  }

  return (
    <main className="wrap page lt">
      <div className="page-head">
        <div className="stack lt-head-t">
          <h1><span className="h-ico" aria-hidden="true"><Icon name="play" /></span>Load test</h1>
          <p className="note">Susun request dan bebannya di sini, lalu jalankan skripnya dengan k6 di komputermu. Hasilnya bisa dibaca lagi di bagian bawah.</p>
        </div>
        <button className="btn ghost sm" onClick={() => { const c = fresh(); setCfg(c); setText(loadText(c)); setOpen(0); setRes(null); }}>Mulai dari kosong</button>
      </div>
      <div className="notice"><Icon name="shield" size={18} /><span>Uji hanya sistem milikmu atau yang kamu punya izin tertulis untuk diuji. Run dari halaman ini memakai server QAtalyst dan dicatat atas nama akunmu. Isian halaman ini hanya disimpan di browser ini.</span></div>

      <div className="lt-mode">
        <div className="seg" role="tablist" aria-label="Cara mengisi">
          <button role="tab" aria-selected={mode === 'teks'} onClick={() => switchMode('teks')}>Tulis sebagai teks</button>
          <button role="tab" aria-selected={mode === 'form'} onClick={() => switchMode('form')}>Isi form</button>
        </div>
        <span className="note">{mode === 'teks' ? 'Satu kotak untuk request dan beban. Isinya sama dengan form.' : 'Perubahan di form ikut tertulis saat kembali ke mode teks.'}</span>
      </div>

      {mode === 'teks' && <section className="card lt-txt" aria-labelledby="lt-txt-h">
        <div className="lt-txt-main stack">
          <div className="row"><h2 id="lt-txt-h" className="grow"><span className="step-n" aria-hidden="true">1</span><span className="step-n" aria-hidden="true">2</span>Rencana test</h2></div>
          <div className="row lt-tpl" aria-label="Contoh">
            <span className="note">Mulai dari contoh:</span>
            {TEMPLATES.map((t) => <button key={t.name} className="btn ghost sm" aria-pressed={text === t.text} onClick={() => applyTemplate(t.text)}>{t.name}</button>)}
          </div>
          <textarea ref={ta} className="mono lt-editor" value={text} onChange={(e) => writeText(e.target.value)} spellCheck={false} rows={18}
            aria-label="Rencana test" aria-describedby="lt-read" placeholder={'GET https://staging.contoh.id/\n\n20 user selama 2 menit\np95 < 500ms'} />
          <details className="lt-cheat">
            <summary>Yang bisa ditulis</summary>
            <dl>{CHEATS.map(([k, v]) => <div key={k}><dt><code>{k}</code></dt><dd>{v}</dd></div>)}</dl>
          </details>
        </div>
        <aside className="lt-read" id="lt-read" aria-live="polite"><div className="lt-read-in">
          <h3>Yang terbaca</h3>
          {parsed.errors.length > 0 && <ul className="lt-errs">{parsed.errors.map((e: any, i: number) => (
            <li key={i}><Icon name="alert" size={16} />{e.line > 0 ? <button className="lt-ln" onClick={() => goLine(e.line)}>Baris {e.line}</button> : null}<span>{e.msg}</span></li>
          ))}</ul>}
          {parsed.errors.length > 0 && parsed.cfg && <p className="note">Skrip di bawah memakai versi terakhir yang benar sampai kesalahan ini diperbaiki.</p>}
          {parsed.cfg && <>
            <ol className="lt-rlist">{parsed.cfg.requests.map((r: any, i: number) => (
              <li key={i}><span className="tag">{r.method}</span><span className="mono lt-url">{r.url}</span>
                {Object.keys(r.extract).length > 0 && <small>ambil {Object.keys(r.extract).join(', ')}</small>}
                {!urlOk(r.url) && <span className="tag warn">URL belum benar</span>}</li>
            ))}</ol>
            <dl className="lt-sum">
              <dt>Beban</dt><dd>{loadSentence(parsed.cfg)}</dd>
              <dt>Batas lulus</dt><dd>{[parsed.cfg.thresholds.p95 && `p95 di bawah ${parsed.cfg.thresholds.p95} ms`, parsed.cfg.thresholds.errorRate !== undefined && `gagal di bawah ${parsed.cfg.thresholds.errorRate}%`].filter(Boolean).join(', ') || 'Tidak ada'}</dd>
              <dt>Jeda</dt><dd>{parsed.cfg.sleep} detik tiap putaran</dd>
            </dl>
          </>}
          {parsed.notes.map((n: string) => <p key={n} className="note">{n}</p>)}
        </div></aside>
      </section>}

      {mode === 'form' && <div className="lt-grid">
        <section className="card stack" aria-labelledby="lt-req">
          <div className="row"><h2 id="lt-req" className="grow"><span className="step-n">1</span><span className="sr-only">. </span>Request <span className="lt-n">({cfg.requests.length})</span></h2>
            <button className="btn soft sm" onClick={() => { set({ requests: [...cfg.requests, { ...emptyRequest(), name: `Request ${cfg.requests.length + 1}` }] }); setOpen(cfg.requests.length); }}><Icon name="plus" size={16} />Tambah request</button></div>
          <details className="lt-imp">
            <summary>Impor dari cURL, Postman v2.1, OpenAPI 3, atau HAR</summary>
            <div className="stack">
              <textarea className="mono" rows={4} value={imp} onChange={(e) => setImp(e.target.value)} aria-label="Teks yang diimpor" placeholder={"curl 'https://staging.contoh.id/api/login' -H 'Content-Type: application/json' --data-raw '{\"email\":\"qa@contoh.id\"}'"} />
              <div className="row"><button className="btn soft sm" disabled={!imp.trim()} onClick={() => doImport(imp)}>Impor teks</button>
                <label className="btn ghost sm"><Icon name="up" size={16} />Pilih file JSON/HAR<input type="file" accept=".json,.har" className="sr-only" onChange={async (e) => { const f = e.target.files?.[0]; if (f) doImport(await f.text()); e.target.value = ''; }} /></label></div>
              <p className="note">Dari Chrome: DevTools, tab Network, klik kanan request, Copy as cURL (bash). Satu halaman penuh: Save all as HAR.</p>
            </div>
          </details>
          <ol className="lt-reqs">
            {cfg.requests.map((r: any, i: number) => (
              <li key={i} className={open === i ? 'on' : ''}>
                <button className="lt-rh" onClick={() => setOpen(open === i ? -1 : i)} aria-expanded={open === i}>
                  <span className="tag">{r.method}</span><strong>{r.name || `Request ${i + 1}`}</strong>
                  <span className="mono muted lt-url">{r.url}</span>
                  {bad.includes(i) && <span className="tag warn">URL belum benar</span>}
                </button>
                {open === i && <div className="stack lt-rb">
                  <div className="lt-mu">
                    <select aria-label="Method" value={r.method} onChange={(e) => setReq(i, { method: e.target.value })}>{METHODS.map((m) => <option key={m}>{m}</option>)}</select>
                    <input aria-label="URL" className="mono" value={r.url} onChange={(e) => setReq(i, { url: e.target.value })} placeholder="https://staging.contoh.id/api/produk" />
                  </div>
                  <label className="f">Nama<input value={r.name} onChange={(e) => setReq(i, { name: e.target.value })} /></label>
                  <div className="lt-2">
                    <TextMap label="Header (Nama: nilai)" sep=":" value={r.headers} placeholder="Accept: application/json" onChange={(v) => setReq(i, { headers: v })} />
                    <TextMap label="Query (kunci=nilai)" sep="=" value={r.query} placeholder="page=1" onChange={(v) => setReq(i, { query: v })} />
                  </div>
                  <div className="lt-2">
                    <label className="f">Auth<select value={r.auth?.type ?? 'none'} onChange={(e) => setReq(i, { auth: { type: e.target.value } })}>
                      <option value="none">Tanpa auth</option><option value="bearer">Bearer token</option><option value="basic">Basic</option><option value="apikey">API key di header</option></select></label>
                    {r.auth?.type === 'bearer' && <label className="f">Token<input className="mono" value={r.auth.token ?? ''} placeholder="{{env.TOKEN}}" onChange={(e) => setReq(i, { auth: { ...r.auth, token: e.target.value } })} /></label>}
                    {r.auth?.type === 'basic' && <div className="lt-2"><label className="f">Username<input value={r.auth.username ?? ''} onChange={(e) => setReq(i, { auth: { ...r.auth, username: e.target.value } })} /></label><label className="f">Password<input className="mono" value={r.auth.password ?? ''} placeholder="{{env.PASSWORD}}" onChange={(e) => setReq(i, { auth: { ...r.auth, password: e.target.value } })} /></label></div>}
                    {r.auth?.type === 'apikey' && <div className="lt-2"><label className="f">Nama header<input value={r.auth.key ?? ''} placeholder="X-API-Key" onChange={(e) => setReq(i, { auth: { ...r.auth, key: e.target.value } })} /></label><label className="f">Nilai<input className="mono" value={r.auth.value ?? ''} placeholder="{{env.API_KEY}}" onChange={(e) => setReq(i, { auth: { ...r.auth, value: e.target.value } })} /></label></div>}
                  </div>
                  {r.auth?.type && r.auth.type !== 'none' && <p className="note">Tulis rahasia sebagai <code>{'{{env.NAMA}}'}</code>, lalu isi saat menjalankan: <code>k6 run -e NAMA=…</code>. Dengan begitu token tidak ikut tertulis di skrip yang kamu bagikan.</p>}
                  <label className="f">Body<select value={r.bodyType} onChange={(e) => setReq(i, { bodyType: e.target.value })}>
                    <option value="none">Tanpa body</option><option value="json">JSON</option><option value="form">Form (a=1&amp;b=2)</option><option value="raw">Teks mentah</option></select></label>
                  {r.bodyType !== 'none' && <textarea className="mono" aria-label="Isi body" rows={5} value={r.body} onChange={(e) => setReq(i, { body: e.target.value })} placeholder={'{"email": "qa@contoh.id"}'} />}
                  {r.bodyType === 'json' && r.body && (() => { try { JSON.parse(r.body.replace(/\{\{\s*[\w.-]+\s*\}\}/g, '0')); return null; } catch { return <p className="field-err"><Icon name="alert" size={16} />Body belum JSON yang valid.</p>; } })()}
                  <TextMap label="Ambil nilai dari respons JSON untuk request berikutnya (var = path)" sep="=" value={r.extract} placeholder="token = data.token" onChange={(v) => setReq(i, { extract: v })} />
                  <p className="note">Nilai yang diambil dipakai di request sesudahnya sebagai <code>{'{{token}}'}</code>.</p>
                  {cfg.requests.length > 1 && <button className="btn ghost sm lt-del" onClick={() => { set({ requests: cfg.requests.filter((_: any, j: number) => j !== i) }); setOpen(-1); }}><Icon name="trash" size={16} />Hapus request ini</button>}
                </div>}
              </li>
            ))}
          </ol>
        </section>

        <section className="card stack" aria-labelledby="lt-load">
          <h2 id="lt-load"><span className="step-n">2</span><span className="sr-only">. </span>Beban</h2>
          <div className="seg" role="tablist" aria-label="Pola beban">
            {Object.keys(PRESET_INFO).map((p) => <button key={p} role="tab" aria-selected={cfg.preset === p} onClick={() => pickPreset(p)}>{p[0].toUpperCase() + p.slice(1)}</button>)}
          </div>
          {cfg.iterations
            ? <div className="notice"><span>Mode iterasi dari teks: {cfg.vus} VU, total {cfg.iterations} iterasi. Pilih pola di atas untuk beralih ke beban berbasis waktu.</span></div>
            : <p className="note">{PRESET_INFO[cfg.preset ?? 'custom']}</p>}
          <div className="lt-2">
            <label className="f">VU dasar<input type="number" min={1} value={cfg.vus} onChange={(e) => { const vus = Math.max(1, Number(e.target.value) || 1); cfg.preset === 'custom' ? set({ vus }) : pickPreset(cfg.preset, vus); }} /></label>
            <label className="f">Jeda tiap putaran (detik)<input type="number" min={0} step={0.5} value={cfg.sleep} onChange={(e) => set({ sleep: Number(e.target.value) })} /></label>
          </div>
          {cfg.iterations ? <label className="f">Total iterasi (dibagi ke semua VU)<input type="number" min={1} value={cfg.iterations} onChange={(e) => set({ iterations: Math.max(1, Number(e.target.value) || 1) })} /></label> : <>
          <div className="table-wrap"><table className="lt-st">
            <thead><tr><th>Tahap</th><th>Durasi (detik)</th><th>Target VU</th><th><span className="sr-only">Hapus</span></th></tr></thead>
            <tbody>{cfg.stages.map((s: any, i: number) => (
              <tr key={i}><td>{i + 1}</td>
                <td><input type="number" min={1} aria-label={`Durasi tahap ${i + 1}`} value={s.duration} onChange={(e) => setStage(i, { duration: Number(e.target.value) })} /></td>
                <td><input type="number" min={0} aria-label={`Target VU tahap ${i + 1}`} value={s.target} onChange={(e) => setStage(i, { target: Number(e.target.value) })} /></td>
                <td><button className="ibtn" aria-label={`Hapus tahap ${i + 1}`} disabled={cfg.stages.length < 2} onClick={() => set({ preset: 'custom', stages: cfg.stages.filter((_: any, j: number) => j !== i) })}><Icon name="x" size={16} /></button></td></tr>
            ))}</tbody>
          </table></div>
          <div className="row"><button className="btn ghost sm" onClick={() => set({ preset: 'custom', stages: [...cfg.stages, { duration: 30, target: cfg.vus }] })}><Icon name="plus" size={16} />Tambah tahap</button>
            <span className="note">Total {dur(total)}, puncak {peak} VU. k6 menaikkan atau menurunkan VU secara bertahap di tiap tahap.</span></div>
          </>}
          <h3>Batas lulus</h3>
          <div className="lt-2">
            <label className="f">95% request lebih cepat dari (ms)<input type="number" min={1} value={cfg.thresholds.p95 ?? ''} onChange={(e) => set({ thresholds: { ...cfg.thresholds, p95: e.target.value ? Number(e.target.value) : undefined } })} /></label>
            <label className="f">Request gagal kurang dari (%)<input type="number" min={0} step={0.1} value={cfg.thresholds.errorRate ?? ''} onChange={(e) => set({ thresholds: { ...cfg.thresholds, errorRate: e.target.value === '' ? undefined : Number(e.target.value) } })} /></label>
          </div>
        </section>
      </div>}

      <section className="card stack lt-go" aria-labelledby="lt-go-h">
        <div className="row lt-go-head">
          <h2 id="lt-go-h" className="grow"><span className="step-n">3</span><span className="sr-only">. </span>Jalankan di sini</h2>
          {running
            ? <button className="btn sm" onClick={() => runAc.current?.abort()}><Icon name="stop" size={16} />Hentikan</button>
            : <button className="btn go sm" disabled={!authed || limitErrs.length > 0 || bad.length > 0 || textBad} onClick={runHere}><Icon name="play" size={16} />Jalankan</button>}
        </div>
        <p className="note">Beban dikirim dari server QAtalyst, paling banyak 50 VU dan 2 menit per run. Untuk yang lebih besar, pakai skrip k6 di bagian 4.</p>
        {authed === false && <div className="notice lt-login"><Icon name="lock" size={18} /><span className="grow">Masuk dulu untuk menjalankan dari sini. Tanpa akun, unduh skrip k6 di bagian 4 dan jalankan di komputermu.</span><Link className="btn soft sm" href="/login?next=/load">Masuk</Link></div>}
        {limitErrs.length > 0 && cfg.requests.length > 0 && <div className="notice bad"><Icon name="alert" size={18} /><span>{limitErrs.join(' ')} Kecilkan bebannya, atau jalankan skrip k6 di komputermu.</span></div>}
        {textBad && <div className="notice bad"><Icon name="alert" size={18} /><span>Perbaiki dulu baris yang belum terbaca di rencana test.</span></div>}
        {envNames.length > 0 && <>
          <div className="lt-2">{envNames.map((n) => <label className="f" key={n}><span className="mono">{`{{env.${n}}}`}</span><input type="password" autoComplete="off" value={env[n] ?? ''} onChange={(e) => setEnv((v) => ({ ...v, [n]: e.target.value }))} /></label>)}</div>
          <p className="note">Nilai di atas hanya dipakai untuk run ini. Tidak disimpan di browser dan tidak dicatat di server.</p>
        </>}
        <div className="lt-termwrap">
          <div className="lt-termbar"><span>Terminal</span>{running && <span className="tag warn">berjalan {Math.round(prog * 100)}%</span>}
            {running && <div className="lt-prog" role="progressbar" aria-label="Kemajuan run" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(prog * 100)}><i style={{ transform: `scaleX(${prog})` }} /></div>}</div>
          <pre className="lt-term" ref={termRef} role="log" aria-label="Terminal" tabIndex={0}>{term.length ? term.join('\n') : '$ siap. Tekan Jalankan untuk mulai; tiap detik muncul satu baris di sini.'}{running && <span className="lt-caret" aria-hidden="true" />}</pre>
        </div>
      </section>

      <section className="card stack lt-out" aria-labelledby="lt-script">
        <div className="row"><h2 id="lt-script" className="grow"><span className="step-n">4</span><span className="sr-only">. </span>Skrip untuk k6 atau JMeter</h2>
          <div className="seg" role="tablist" aria-label="Format skrip">
            <button role="tab" aria-selected={out === 'k6'} onClick={() => setOut('k6')}>k6</button>
            <button role="tab" aria-selected={out === 'jmx'} onClick={() => setOut('jmx')}>JMeter</button>
          </div></div>
        {bad.length > 0 && <div className="notice bad"><Icon name="alert" size={18} /><span>URL request {bad.map((i: number) => i + 1).join(', ')} belum diawali http:// atau https://. Skrip tetap dibuat, tapi request itu akan gagal.</span></div>}
        <div className="lt-codebox">
          <div className="lt-codebar">
            <button className="btn soft sm" onClick={() => copyText(script, 'Skrip tersalin.')}><Icon name="copy" size={16} />Salin</button>
            <button className="btn ghost sm" onClick={() => download(file, script, out === 'k6' ? 'text/javascript' : 'application/xml')}><Icon name="down" size={16} />Unduh {file}</button>
          </div>
          <textarea className="mono lt-code" readOnly rows={16} spellCheck={false} wrap="off" aria-label={`Skrip ${out === 'k6' ? 'k6' : 'JMeter'}`} value={script} />
        </div>
        <div className="lt-run">
          <p>Jalankan dari folder tempat file itu disimpan:</p>
          <div className="row"><code>{cmd}</code><button className="copy" onClick={() => copyText(cmd, 'Perintah tersalin.')}><Icon name="copy" size={14} />Salin</button></div>
          <p className="note">{out === 'k6' ? <>Belum punya k6? Unduh di <a href="https://grafana.com/docs/k6/latest/set-up/install-k6/" target="_blank" rel="noreferrer">grafana.com/docs/k6</a>. Coba Smoke dulu sebelum menaikkan beban.</> : 'JMeter tidak punya batas p95 bawaan, jadi batas waktu dipasang per request (Duration Assertion).'}</p>
        </div>
      </section>

      <section className="card stack" aria-labelledby="lt-res">
        <div className="row"><h2 id="lt-res" className="grow"><span className="step-n">5</span><span className="sr-only">. </span>Laporan</h2>
          {res && <button className="btn ghost sm" onClick={() => download('laporan-load-test.json', JSON.stringify(res, null, 2), 'application/json')}><Icon name="down" size={16} />Unduh laporan (JSON)</button>}</div>
        <p className="note">Hasil dari tombol Jalankan muncul di sini otomatis. Hasil k6 dari komputermu bisa dibuka lewat hasil.json.</p>
        <details className="lt-imp">
          <summary>Buka hasil k6 (hasil.json)</summary>
          <div className="stack">
            <div className="row"><label className="btn soft sm"><Icon name="up" size={16} />Pilih hasil.json<input type="file" accept=".json" className="sr-only" onChange={async (e) => { const f = e.target.files?.[0]; if (f) readResult(await f.text()); e.target.value = ''; }} /></label></div>
            <textarea className="mono" rows={3} aria-label="Isi hasil.json" placeholder='{"metrics": {"http_req_duration": …}}' onChange={(e) => e.target.value.trim() ? readResult(e.target.value) : (setRes(null), setResErr(''))} />
          </div>
        </details>
        <p className="field-err" role="alert">{resErr && <><Icon name="alert" size={16} />{resErr}</>}</p>
        {!res && !resErr && <div className="empty"><Figure name="plot" className="empty-fig" label="Grafik batang yang masih rata: belum ada laporan" /><p>Belum ada laporan.</p></div>}
        {res && <div className="stack lt-report">
          {(() => {
            // Vonis selalu berupa kata; warna ok/bad hanya menegaskan.
            const tone = res.partial || res.cases.length === 0 ? 'none' : res.status === 'failed' ? 'bad' : 'ok';
            const word = res.partial ? 'Dihentikan' : res.cases.length === 0 ? 'Selesai' : res.status === 'failed' ? 'Tidak lulus' : 'Lulus';
            return <div className={`lt-verdict lt-v-${tone}`}>
              <p className="lt-vline" role="status"><Icon name={res.status === 'passed' ? 'check' : 'alert'} size={20} /><strong>{word}</strong>
                <span>{res.partial ? 'Run dihentikan sebelum selesai. Angka di bawah dihitung dari detik yang sempat berjalan; persentil dan batas lulus tidak dihitung.' : res.cases.length === 0 ? 'Test selesai. Tidak ada batas lulus yang dipasang.' : res.status === 'failed' ? `${res.cases.filter((c: any) => c.status === 'failed').length} dari ${res.cases.length} batas lulus dilanggar.` : `Lulus semua ${res.cases.length} batas.`}</span></p>
              <dl className="lt-big">
                <div><dt>Waktu respons p95</dt><dd><b>{res.summary.p95 == null ? '–' : Math.round(res.summary.p95)}</b><span>ms</span></dd></div>
                <div><dt>Gagal</dt><dd><b>{(res.summary.error_rate * 100).toFixed(2)}</b><span>%</span></dd></div>
                <div><dt>Laju request</dt><dd><b>{res.summary.rps.toFixed(1)}</b><span>per detik</span></dd></div>
              </dl>
            </div>;
          })()}
          <dl className="lt-small">
            <div><dt>Request</dt><dd>{res.summary.requests.toLocaleString('id-ID')}</dd></div>
            <div><dt>Median</dt><dd>{ms(res.summary.p50)}</dd></div>
            <div><dt>p90</dt><dd>{ms(res.summary.p90)}</dd></div>
            <div><dt>p99</dt><dd>{ms(res.summary.p99)}</dd></div>
            {res.summary.vus_max != null && <div><dt>VU puncak</dt><dd>{res.summary.vus_max}</dd></div>}
            {res.summary.iterations != null && <div><dt>Iterasi selesai</dt><dd>{res.summary.iterations.toLocaleString('id-ID')}</dd></div>}
            {res.duration_ms > 0 && <div><dt>Durasi</dt><dd>{dur(Math.round(res.duration_ms / 1000))}</dd></div>}
          </dl>
          {res.cases.length > 0 && <ul className="lt-th">{res.cases.map((c: any) => (
            <li key={c.name}><span className={`tag ${c.status === 'failed' ? 'bad' : 'ok'}`}>{c.status === 'failed' ? 'Dilanggar' : 'Lulus'}</span><code>{c.name}</code></li>
          ))}</ul>}
          {res.timeline?.length > 0 && <>
            <div className="lt-charts">
              <Chart title="Waktu respons p95 per detik (ms)" rows={res.timeline} y={(r) => r.p95} unit="ms"
                limit={Number(res.cases.map((c: any) => /p\(95\)\s*<\s*([\d.]+)/.exec(c.name)?.[1]).find(Boolean)) || undefined} />
              <Chart title="Request per detik" rows={res.timeline} y={(r) => r.reqs} unit="request" />
              <Chart title="VU aktif" rows={res.timeline} y={(r) => r.vus} unit="VU" />
            </div>
            <details className="lt-imp">
              <summary>Lihat sebagai tabel per detik</summary>
              <div className="table-wrap"><table className="lt-tab">
                <thead><tr><th>Detik</th><th>VU</th><th>Request</th><th>Gagal</th><th>p95 (ms)</th></tr></thead>
                <tbody>{res.timeline.map((r: any) => <tr key={r.t}><td>{r.t}</td><td>{r.vus}</td><td>{r.reqs}</td><td>{r.fails}</td><td>{r.p95 == null ? '–' : Math.round(r.p95)}</td></tr>)}</tbody>
              </table></div>
            </details>
          </>}
          {res.requests?.length > 0 && <div className="table-wrap"><table className="lt-tab">
            <caption className="lt-cap">Per request</caption>
            <thead><tr><th>Request</th><th>Jumlah</th><th>Gagal</th><th>Median</th><th>p95</th><th>Terlama</th></tr></thead>
            <tbody>{res.requests.map((r: any) => <tr key={r.name}><td className="lt-name">{r.name}</td><td>{r.count.toLocaleString('id-ID')}</td><td>{r.fails ? <span className="tag bad">{r.fails}</span> : 0}</td><td>{ms(r.p50)}</td><td>{ms(r.p95)}</td><td>{ms(r.max)}</td></tr>)}</tbody>
          </table></div>}
          {res.errors?.length > 0 && <div className="stack lt-errsec">
            <h3>Galat terbanyak</h3>
            <ul className="lt-th">{res.errors.map((e: any) => <li key={e.msg}><span className="tag bad">{e.count}×</span><code>{e.msg}</code></li>)}</ul>
          </div>}
        </div>}
      </section>
    </main>
  );
}
