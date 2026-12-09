'use client';
import { useEffect, useState } from 'react';
import { PRESETS, emptyRequest, importRequests, k6Script, jmeterPlan, totalDuration, maxVus, parseK6Summary } from '@qatalyst/core';
import { Icon } from '@/components/icons';
import { copyText, download, toast } from '@/components/ui';

// Beban dijalankan k6 di komputer pengguna, bukan dari server QAtalyst: situs publik tidak boleh jadi alat membanjiri situs orang.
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
const fresh = () => ({ requests: [{ ...emptyRequest(), name: 'Halaman utama' }], preset: 'smoke', vus: 10, stages: PRESETS.smoke(10), thresholds: { p95: 500, errorRate: 1 }, sleep: 1 });

// Header/query/extract diedit sebagai teks per baris: "Nama: nilai", "kunci=nilai", "var = json.path".
const toText = (o: Record<string, string> = {}, sep: string) => Object.entries(o).map(([k, v]) => `${k}${sep === ':' ? ': ' : sep}${v}`).join('\n');
const fromText = (t: string, sep: string) => Object.fromEntries(t.split('\n').map((l) => { const i = l.indexOf(sep); return i > 0 ? [l.slice(0, i).trim(), l.slice(i + sep.length).trim()] : null; }).filter(Boolean) as [string, string][]);
const urlOk = (u: string) => { try { return /^https?:$/.test(new URL(u.replace(/\{\{[^}]*\}\}/g, 'x')).protocol); } catch { return false; } };
const dur = (s: number) => (s >= 3600 ? `${Math.floor(s / 3600)} jam ${Math.round((s % 3600) / 60)} menit` : s >= 60 ? `${Math.floor(s / 60)} menit${s % 60 ? ` ${s % 60} detik` : ''}` : `${s} detik`);
const ms = (v: number | null) => (v == null ? '–' : `${Math.round(v)} ms`);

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

  useEffect(() => { try { setCfg(JSON.parse(localStorage.getItem(KEY) ?? '') ?? fresh()); } catch { setCfg(fresh()); } }, []);
  useEffect(() => { if (cfg) localStorage.setItem(KEY, JSON.stringify(cfg)); }, [cfg]);
  if (!cfg) return <main className="wrap page"><div className="page-head"><h1>Load test</h1></div></main>;

  const set = (patch: any) => setCfg((c: any) => ({ ...c, ...patch }));
  const setReq = (i: number, patch: any) => set({ requests: cfg.requests.map((r: any, j: number) => (j === i ? { ...r, ...patch } : r)) });
  const setStage = (i: number, patch: any) => set({ preset: 'custom', stages: cfg.stages.map((s: any, j: number) => (j === i ? { ...s, ...patch } : s)) });
  const pickPreset = (p: string, vus = cfg.vus) => set(p === 'custom' ? { preset: p } : { preset: p, vus, stages: PRESETS[p](vus) });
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
  function readResult(text: string) {
    try { setRes(parseK6Summary(JSON.parse(text))); setResErr(''); }
    catch { setRes(null); setResErr('Bukan file ringkasan k6. Pakai hasil.json dari perintah di atas (opsi --summary-export).'); }
  }

  return (
    <main className="wrap page lt">
      <div className="page-head">
        <div className="stack" style={{ gap: 6 }}>
          <h1>Load test</h1>
          <p className="note">Susun request dan bebannya di sini, lalu jalankan skripnya dengan k6 di komputermu. Hasilnya bisa dibaca lagi di bagian bawah.</p>
        </div>
        <button className="btn ghost sm" onClick={() => { setCfg(fresh()); setOpen(0); setRes(null); }}>Mulai dari kosong</button>
      </div>
      <div className="notice"><Icon name="shield" size={18} /><span>Uji hanya sistem milikmu atau yang kamu punya izin tertulis untuk diuji. Beban tidak dikirim dari server QAtalyst, dan isian halaman ini hanya disimpan di browser ini.</span></div>

      <div className="lt-grid">
        <section className="card stack" aria-labelledby="lt-req">
          <div className="row"><h2 id="lt-req" className="grow">1. Request <span className="muted">({cfg.requests.length})</span></h2>
            <button className="btn soft sm" onClick={() => { set({ requests: [...cfg.requests, { ...emptyRequest(), name: `Request ${cfg.requests.length + 1}` }] }); setOpen(cfg.requests.length); }}><Icon name="plus" size={16} />Tambah request</button></div>
          <details className="lt-imp">
            <summary>Impor dari cURL, Postman v2.1, OpenAPI 3, atau HAR</summary>
            <div className="stack">
              <textarea className="mono" rows={4} value={imp} onChange={(e) => setImp(e.target.value)} aria-label="Teks yang diimpor" placeholder={"curl 'https://staging.contoh.id/api/login' -H 'Content-Type: application/json' --data-raw '{\"email\":\"qa@contoh.id\"}'"} />
              <div className="row"><button className="btn dark sm" disabled={!imp.trim()} onClick={() => doImport(imp)}>Impor teks</button>
                <label className="btn ghost sm"><Icon name="up" size={16} />Pilih file JSON/HAR<input type="file" accept=".json,.har" hidden onChange={async (e) => { const f = e.target.files?.[0]; if (f) doImport(await f.text()); e.target.value = ''; }} /></label></div>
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
                  {cfg.requests.length > 1 && <button className="btn ghost sm" style={{ justifySelf: 'start' }} onClick={() => { set({ requests: cfg.requests.filter((_: any, j: number) => j !== i) }); setOpen(-1); }}><Icon name="trash" size={16} />Hapus request ini</button>}
                </div>}
              </li>
            ))}
          </ol>
        </section>

        <section className="card stack" aria-labelledby="lt-load">
          <h2 id="lt-load">2. Beban</h2>
          <div className="seg" role="tablist" aria-label="Pola beban">
            {Object.keys(PRESET_INFO).map((p) => <button key={p} role="tab" aria-selected={cfg.preset === p} onClick={() => pickPreset(p)}>{p[0].toUpperCase() + p.slice(1)}</button>)}
          </div>
          <p className="note">{PRESET_INFO[cfg.preset ?? 'custom']}</p>
          <div className="lt-2">
            <label className="f">VU dasar<input type="number" min={1} value={cfg.vus} onChange={(e) => { const vus = Math.max(1, Number(e.target.value) || 1); cfg.preset === 'custom' ? set({ vus }) : pickPreset(cfg.preset, vus); }} /></label>
            <label className="f">Jeda tiap putaran (detik)<input type="number" min={0} step={0.5} value={cfg.sleep} onChange={(e) => set({ sleep: Number(e.target.value) })} /></label>
          </div>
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
          <h3>Batas lulus</h3>
          <div className="lt-2">
            <label className="f">95% request lebih cepat dari (ms)<input type="number" min={1} value={cfg.thresholds.p95 ?? ''} onChange={(e) => set({ thresholds: { ...cfg.thresholds, p95: e.target.value ? Number(e.target.value) : undefined } })} /></label>
            <label className="f">Request gagal kurang dari (%)<input type="number" min={0} step={0.1} value={cfg.thresholds.errorRate ?? ''} onChange={(e) => set({ thresholds: { ...cfg.thresholds, errorRate: e.target.value === '' ? undefined : Number(e.target.value) } })} /></label>
          </div>
        </section>
      </div>

      <section className="card stack lt-out" aria-labelledby="lt-script">
        <div className="row"><h2 id="lt-script" className="grow">3. Skrip</h2>
          <div className="seg" role="tablist" aria-label="Format skrip">
            <button role="tab" aria-selected={out === 'k6'} onClick={() => setOut('k6')}>k6</button>
            <button role="tab" aria-selected={out === 'jmx'} onClick={() => setOut('jmx')}>JMeter</button>
          </div></div>
        {bad.length > 0 && <div className="notice bad"><Icon name="alert" size={18} /><span>URL request {bad.map((i: number) => i + 1).join(', ')} belum diawali http:// atau https://. Skrip tetap dibuat, tapi request itu akan gagal.</span></div>}
        <pre className="lt-code" tabIndex={0} aria-label={`Skrip ${out === 'k6' ? 'k6' : 'JMeter'}`}>{script}</pre>
        <div className="row">
          <button className="btn dark sm" onClick={() => copyText(script, 'Skrip tersalin.')}><Icon name="copy" size={16} />Salin</button>
          <button className="btn ghost sm" onClick={() => download(file, script, out === 'k6' ? 'text/javascript' : 'application/xml')}><Icon name="down" size={16} />Unduh {file}</button>
        </div>
        <div className="lt-run">
          <p>Jalankan dari folder tempat file itu disimpan:</p>
          <div className="row"><code className="grow">{cmd}</code><button className="copy" onClick={() => copyText(cmd, 'Perintah tersalin.')}><Icon name="copy" size={14} />Salin</button></div>
          <p className="note">{out === 'k6' ? <>Belum punya k6? Unduh di <a href="https://grafana.com/docs/k6/latest/set-up/install-k6/" target="_blank" rel="noreferrer">grafana.com/docs/k6</a>. Coba Smoke dulu sebelum menaikkan beban.</> : 'JMeter tidak punya batas p95 bawaan, jadi batas waktu dipasang per request (Duration Assertion).'}</p>
        </div>
      </section>

      <section className="card stack" aria-labelledby="lt-res">
        <h2 id="lt-res">4. Baca hasil k6</h2>
        <p className="note">Pilih file hasil.json yang dibuat perintah k6 di atas, atau tempel isinya.</p>
        <div className="row">
          <label className="btn dark sm"><Icon name="up" size={16} />Pilih hasil.json<input type="file" accept=".json" hidden onChange={async (e) => { const f = e.target.files?.[0]; if (f) readResult(await f.text()); e.target.value = ''; }} /></label>
        </div>
        <textarea className="mono" rows={3} aria-label="Isi hasil.json" placeholder='{"metrics": {"http_req_duration": …}}' onChange={(e) => e.target.value.trim() ? readResult(e.target.value) : (setRes(null), setResErr(''))} />
        <p className="field-err" role="alert">{resErr && <><Icon name="alert" size={16} />{resErr}</>}</p>
        {res && <div className="stack">
          <div className={`notice${res.status === 'failed' ? ' bad' : ''}`} role="status"><Icon name={res.status === 'failed' ? 'alert' : 'check'} size={18} />
            <span>{res.cases.length === 0 ? 'Test selesai. Tidak ada batas lulus yang dipasang.' : res.status === 'failed' ? `${res.cases.filter((c: any) => c.status === 'failed').length} dari ${res.cases.length} batas lulus dilanggar.` : `Lulus semua ${res.cases.length} batas.`}</span></div>
          <dl className="kv lt-kv">
            <dt>Request</dt><dd>{res.summary.requests.toLocaleString('id-ID')} ({res.summary.rps.toFixed(1)} per detik)</dd>
            <dt>Gagal</dt><dd>{(res.summary.error_rate * 100).toFixed(2)}%</dd>
            <dt>Waktu respons</dt><dd>median {ms(res.summary.p50)} · p90 {ms(res.summary.p90)} · p95 {ms(res.summary.p95)} · p99 {ms(res.summary.p99)}</dd>
            {res.summary.vus_max != null && <><dt>VU puncak</dt><dd>{res.summary.vus_max}</dd></>}
            {res.duration_ms > 0 && <><dt>Durasi</dt><dd>{dur(Math.round(res.duration_ms / 1000))}</dd></>}
          </dl>
          {res.cases.length > 0 && <ul className="lt-th">{res.cases.map((c: any) => (
            <li key={c.name}><span className={`tag${c.status === 'failed' ? ' warn' : ''}`}>{c.status === 'failed' ? 'Dilanggar' : 'Lulus'}</span><code>{c.name}</code></li>
          ))}</ul>}
        </div>}
      </section>
    </main>
  );
}
