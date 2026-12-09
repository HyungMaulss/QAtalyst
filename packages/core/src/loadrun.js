import { requestHeaders, withQuery, totalDuration, maxVus } from './load.js';

// Menjalankan rencana load test tanpa k6: dipakai tombol "Jalankan di sini". Pengiriman request disuntik lewat `send`
// supaya aturan jaringan (blokir IP internal, batas waktu) tetap di server, dan modul ini bisa dites dengan server lokal.
// Hasilnya berbentuk sama dengan parseK6Summary, ditambah timeline per detik, statistik per request, dan contoh galat.

const SAMPLES = 100000;
const sample = (s, v) => { s.n++; s.sum += v; if (s.v.length < SAMPLES) s.v.push(v); else { const j = Math.floor(Math.random() * s.n); if (j < SAMPLES) s.v[j] = v; } };
const stat = () => ({ n: 0, sum: 0, fails: 0, v: [] });
const pct = (sorted, p) => (sorted.length ? sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1))] : null);
const fill = (s, vars, env) => String(s ?? '').replace(/\{\{\s*([\w.-]+)\s*\}\}/g, (_, v) => String((v.startsWith('env.') ? env[v.slice(4)] : vars[v]) ?? ''));
const pick = (o, path) => String(path).replace(/\[(\d+)\]/g, '.$1').split('.').filter(Boolean).reduce((x, k) => (x == null ? undefined : x[k]), o);
const wait = (ms, signal) => new Promise((r) => {
  if (ms <= 0 || signal?.aborted) return r();
  const t = setTimeout(r, ms);
  signal?.addEventListener('abort', () => { clearTimeout(t); r(); }, { once: true });
});

// Batas untuk "Jalankan di sini". Rencana yang lebih besar dijalankan dengan k6 di komputer pengguna.
export function runLimits(cfg, { maxVus: MV = 50, maxSeconds: MS = 120, maxIterations: MI = 10000 } = {}) {
  const errs = [];
  if (!cfg?.requests?.length) return ['Belum ada request.'];
  const vus = cfg.iterations ? Number(cfg.vus) || 1 : maxVus(cfg.stages);
  if (vus > MV) errs.push(`Paling banyak ${MV} VU untuk dijalankan di sini; rencana ini ${vus} VU.`);
  if (!cfg.iterations && totalDuration(cfg.stages) > MS) errs.push(`Paling lama ${MS} detik untuk dijalankan di sini; rencana ini ${totalDuration(cfg.stages)} detik.`);
  if (cfg.iterations && cfg.iterations > MI) errs.push(`Paling banyak ${MI} iterasi; rencana ini ${cfg.iterations}.`);
  if (!cfg.iterations && maxVus(cfg.stages) < 1) errs.push('Target VU semua tahap masih 0.');
  return errs;
}

export async function runLoad(cfg, { send, env = {}, signal, onTick, maxSeconds = 120, graceMs = 10000, now = () => Date.now() }) {
  const inner = new AbortController();
  const abort = () => inner.abort();
  signal?.addEventListener('abort', abort, { once: true });
  const iterMode = Number(cfg.iterations) > 0;
  const limit = iterMode ? maxSeconds : Math.min(totalDuration(cfg.stages), maxSeconds);
  const target = (sec) => {
    if (iterMode) return Math.max(1, Number(cfg.vus) || 1);
    let start = 0, prev = 0;
    for (const s of cfg.stages) {
      const d = Number(s.duration) || 0, to = Number(s.target) || 0;
      if (sec < start + d) return Math.round(prev + ((to - prev) * (sec - start)) / d);
      start += d; prev = to;
    }
    return 0;
  };

  const all = stat(), per = new Map(), errors = new Map(), timeline = [];
  let bucket = stat(), active = 0, peak = 0, claimed = 0, done = 0, want = 0, stopped = false;
  const record = (name, ms, err) => {
    if (!per.has(name)) per.set(name, stat());
    for (const s of [all, per.get(name), bucket]) { sample(s, ms); if (err) s.fails++; }
    if (err) errors.set(err, (errors.get(err) ?? 0) + 1);
  };

  const vu = async (id) => {
    active++; peak = Math.max(peak, active);
    try {
      while (!stopped && id < want) {
        if (iterMode && claimed >= cfg.iterations) break;
        claimed++;
        const vars = {};
        for (const r of cfg.requests) {
          if (stopped && inner.signal.aborted) break;
          const url = fill(withQuery(r.url, r.query), vars, env);
          const headers = Object.fromEntries(Object.entries(requestHeaders(r)).map(([k, v]) => [k, fill(v, vars, env)]));
          const body = r.bodyType === 'none' || !r.body ? undefined : fill(r.body, vars, env);
          const t = now();
          let status = 0, text = '', err = null;
          try { ({ status, text } = await send({ method: String(r.method || 'GET').toUpperCase(), url, headers, body, signal: inner.signal })); }
          catch (e) { err = e?.message || String(e); }
          if (!err && (status < 200 || status >= 400)) err = `HTTP ${status}`;
          record(r.name || url, now() - t, err);
          if (!err) for (const [k, p] of Object.entries(r.extract ?? {})) if (k && p) { try { vars[k] = pick(JSON.parse(text), p); } catch { /* bukan JSON */ } }
        }
        done++;
        await wait((Number(cfg.sleep) || 0) * 1000, inner.signal);
      }
    } finally { active--; }
  };

  const t0 = now(), running = new Set(), slots = [];
  let sec = 0;
  const flush = (t) => {
    const v = [...bucket.v].sort((a, b) => a - b);
    const row = { t, vus: active, reqs: bucket.n, fails: bucket.fails, p95: pct(v, 95) };
    timeline.push(row);
    bucket = stat();
    onTick?.({ ...row, iterations: done });
  };
  while (true) {
    const el = (now() - t0) / 1000;
    if (inner.signal.aborted || el >= limit || (iterMode && claimed >= cfg.iterations && active === 0)) break;
    want = target(el);
    for (let id = 0; id < want; id++) {
      if (slots[id]) continue;
      slots[id] = true;
      const p = vu(id).finally(() => { slots[id] = false; running.delete(p); });
      running.add(p);
    }
    while (el >= sec + 1) flush(++sec);
    await wait(100, inner.signal);
  }
  stopped = true; want = 0;
  const leftover = Promise.allSettled([...running]);
  await Promise.race([leftover, wait(graceMs)]);
  inner.abort();
  await leftover;
  if (bucket.n || !timeline.length) flush(sec + 1);
  signal?.removeEventListener('abort', abort);

  const secs = Math.max(0.001, (now() - t0) / 1000);
  const v = [...all.v].sort((a, b) => a - b);
  const summary = {
    requests: all.n, rps: all.n / secs, p50: pct(v, 50), p90: pct(v, 90), p95: pct(v, 95), p99: pct(v, 99),
    avg: all.n ? all.sum / all.n : null, error_rate: all.n ? all.fails / all.n : 0, vus_max: peak, iterations: done,
  };
  const cases = [];
  const th = cfg.thresholds ?? {};
  if (th.p95) cases.push({ name: `http_req_duration: p(95)<${th.p95}`, status: summary.p95 != null && summary.p95 < th.p95 ? 'passed' : 'failed', error: null });
  if (th.errorRate !== undefined && th.errorRate !== '' && th.errorRate !== null) cases.push({ name: `http_req_failed: rate<${Number(th.errorRate) / 100}`, status: summary.error_rate < Number(th.errorRate) / 100 ? 'passed' : 'failed', error: null });
  return {
    kind: 'load', format: 'QAtalyst', status: cases.some((c) => c.status === 'failed') ? 'failed' : 'passed',
    stopped: !!signal?.aborted, duration_ms: Math.round(secs * 1000), cases, summary, timeline,
    requests: [...per].map(([name, s]) => { const x = [...s.v].sort((a, b) => a - b); return { name, count: s.n, fails: s.fails, p50: pct(x, 50), p95: pct(x, 95), max: x[x.length - 1] ?? null }; }),
    errors: [...errors].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([msg, count]) => ({ msg, count })),
  };
}
