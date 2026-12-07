import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, existsSync, openSync, readSync, fstatSync, closeSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { k6Script, parseK6Summary } from '@qatalyst/core';

const pct = (sorted, p) => (sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))] : null);

// Agregasi titik metrik k6 (--out json) per jendela waktu.
export function aggregate(lines, seconds) {
  const d = [];
  let reqs = 0, failSum = 0, failN = 0, vus = null;
  for (const line of lines) {
    let p;
    try { p = JSON.parse(line); } catch { continue; }
    if (p.type !== 'Point') continue;
    const v = p.data.value;
    if (p.metric === 'http_req_duration') d.push(v);
    else if (p.metric === 'http_reqs') reqs += v;
    else if (p.metric === 'http_req_failed') { failSum += v; failN++; }
    else if (p.metric === 'vus') vus = v;
  }
  d.sort((a, b) => a - b);
  return { rps: reqs / Math.max(seconds, 1), p50: pct(d, 50), p90: pct(d, 90), p95: pct(d, 95), p99: pct(d, 99), error_rate: failN ? failSum / failN : 0, vus };
}

export async function runLoad({ config, onMetric = async () => {}, shouldStop = async () => false, k6 = process.env.K6_PATH || 'k6', interval = 5000 }) {
  const dir = mkdtempSync(join(tmpdir(), 'qatalyst-k6-'));
  const points = join(dir, 'points.json'), summaryFile = join(dir, 'summary.json');
  writeFileSync(join(dir, 'script.js'), k6Script(config));
  const proc = spawn(k6, ['run', '--quiet', '--no-color', '--system-tags=status,method,name', '--summary-trend-stats=avg,min,med,max,p(90),p(95),p(99)', '--out', `json=${points}`, `--summary-export=${summaryFile}`, 'script.js'], { cwd: dir });
  const log = [];
  const keep = (b) => { log.push(...String(b).split(/\r?\n/).filter(Boolean)); if (log.length > 200) log.splice(0, log.length - 200); };
  proc.stdout.on('data', keep);
  proc.stderr.on('data', keep);
  const exit = new Promise((res) => { proc.on('close', res); proc.on('error', (e) => { keep(`Gagal menjalankan k6: ${e.message}`); res(-1); }); });

  const started = Date.now();
  let offset = 0, rest = '', last = started, busy = false, stopped = false;
  const flush = async () => {
    if (busy || !existsSync(points)) return;
    busy = true;
    try {
      const fd = openSync(points, 'r');
      const size = fstatSync(fd).size;
      const buf = Buffer.alloc(size - offset);
      readSync(fd, buf, 0, buf.length, offset);
      closeSync(fd);
      offset = size;
      const chunk = rest + buf.toString('utf8');
      const lines = chunk.split('\n');
      rest = lines.pop();
      const now = Date.now();
      if (lines.length) await onMetric({ t: Math.round((now - started) / 1000), ...aggregate(lines, (now - last) / 1000) });
      last = now;
    } finally { busy = false; }
  };
  const timer = setInterval(async () => {
    await flush().catch((e) => keep(`metrik: ${e.message}`));
    if (!stopped && (await shouldStop().catch(() => false))) { stopped = true; keep('Dihentikan oleh pengguna (stop darurat)'); proc.kill(); }
  }, interval);

  const code = await exit;
  clearInterval(timer);
  await flush().catch(() => {});
  let parsed = null;
  try { parsed = parseK6Summary(JSON.parse(readFileSync(summaryFile, 'utf8'))); } catch { /* k6 gagal/dihentikan sebelum ringkasan */ }
  rmSync(dir, { recursive: true, force: true });
  return {
    status: stopped ? 'cancelled' : code === 0 ? 'passed' : 'failed',
    exitCode: code,
    duration_ms: Date.now() - started,
    summary: { ...(parsed?.summary ?? {}), thresholds: parsed?.cases ?? [] },
    log: log.join('\n'),
  };
}
