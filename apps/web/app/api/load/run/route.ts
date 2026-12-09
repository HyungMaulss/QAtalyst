import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import { runLoad, runLimits } from '@qatalyst/core';
import { serverClient } from '@/lib/supabase/server';
import { ALLOW, lookupFor, privateIp } from '@/lib/px';

// "Jalankan di sini" pada halaman Load test. Beban dikirim dari server QAtalyst, jadi dibatasi:
// hanya akun yang masuk (akun dibuat admin), paling banyak 50 VU dan 2 menit, IP internal diblokir, dan tiap run dicatat.
// shortcut: satu pengguna bisa membuka beberapa run sekaligus dari tab berbeda; tambahkan kunci per pengguna di DB kalau disalahgunakan.
export const dynamic = 'force-dynamic';
export const maxDuration = 150;
const LIMITS = { maxVus: 50, maxSeconds: 120, maxIterations: 10000 };
const MAX_READ = 1048576;

function sender(maxSockets: number) {
  const opts = { keepAlive: true, maxSockets };
  const agents: Record<string, http.Agent> = { 'http:': new http.Agent(opts), 'https:': new https.Agent(opts) };
  const send = ({ method, url, headers, body, signal }: { method: string; url: string; headers: Record<string, string>; body?: string; signal: AbortSignal }) =>
    new Promise<{ status: number; text: string }>((resolve, reject) => {
      let u: URL;
      try { u = new URL(url); } catch { return reject(new Error('URL tidak valid')); }
      if (!/^https?:$/.test(u.protocol)) return reject(new Error('Hanya http dan https'));
      const host = u.hostname.replace(/^\[|\]$/g, '').toLowerCase(), allow = ALLOW.has(host);
      if (!allow && net.isIP(host) && privateIp(host)) return reject(new Error('Alamat jaringan internal diblokir'));
      const r = (u.protocol === 'https:' ? https : http).request(u, { method, headers, agent: agents[u.protocol], lookup: lookupFor(allow), timeout: 15000, signal }, (res) => {
        const chunks: Buffer[] = [];
        let n = 0;
        res.on('data', (c: Buffer) => { n += c.length; if (n <= MAX_READ) chunks.push(c); });
        res.on('end', () => resolve({ status: res.statusCode ?? 0, text: Buffer.concat(chunks).toString('utf8') }));
        res.on('error', reject);
      });
      r.on('timeout', () => r.destroy(new Error('Tidak dijawab dalam 15 detik')));
      r.on('error', (e: any) => reject(e.code === 'EQATBLOCKED' ? new Error('Alamat jaringan internal diblokir') : e.name === 'AbortError' ? new Error('Dihentikan') : new Error(e.code ? `${e.code}: ${e.message}` : e.message)));
      if (body) r.write(body);
      r.end();
    });
  return { send, close: () => Object.values(agents).forEach((a) => a.destroy()) };
}

export async function POST(req: Request) {
  const sb = await serverClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return Response.json({ error: 'Masuk dulu untuk menjalankan load test dari server QAtalyst. Tanpa akun, unduh skrip k6 dan jalankan di komputermu.' }, { status: 401 });
  const body = await req.json().catch(() => null);
  const cfg = body?.cfg;
  // Nilai {{env.X}} hanya dipakai selama run ini, tidak disimpan dan tidak dicatat.
  const env = Object.fromEntries(Object.entries(body?.env ?? {}).filter(([k, v]) => /^[\w.-]{1,64}$/.test(k) && typeof v === 'string').map(([k, v]) => [k, String(v).slice(0, 4096)]));
  const errs = runLimits(cfg, LIMITS);
  if (errs.length) return Response.json({ error: errs.join(' ') }, { status: 400 });

  const hosts = [...new Set(cfg.requests.map((r: any) => { try { return new URL(String(r.url)).host; } catch { return String(r.url).slice(0, 80); } }))];
  const peak = cfg.iterations ? Number(cfg.vus) || 1 : Math.max(...cfg.stages.map((s: any) => Number(s.target) || 0));
  await sb.from('activity_logs').insert({ action: 'load_run', detail: { hosts, vus: peak, stages: cfg.stages?.length ?? 0, iterations: cfg.iterations ?? null } });

  const ac = new AbortController();
  req.signal.addEventListener('abort', () => ac.abort());
  const enc = new TextEncoder();
  const stream = new ReadableStream({
    async start(ctl) {
      const line = (o: unknown) => { try { ctl.enqueue(enc.encode(JSON.stringify(o) + '\n')); } catch { /* klien sudah menutup */ } };
      const { send, close } = sender(Math.max(1, peak));
      line({ type: 'start', hosts, vus: peak });
      try {
        const report = await runLoad(cfg, { send, env, signal: ac.signal, maxSeconds: LIMITS.maxSeconds, onTick: (t: unknown) => line({ type: 'tick', ...(t as object) }) });
        line({ type: 'done', report });
      } catch (e: any) {
        line({ type: 'error', msg: e?.message ?? String(e) });
      } finally {
        close();
        try { ctl.close(); } catch { /* sudah ditutup */ }
      }
    },
    cancel() { ac.abort(); },
  });
  return new Response(stream, { headers: { 'content-type': 'application/x-ndjson; charset=utf-8', 'cache-control': 'no-store', 'x-accel-buffering': 'no' } });
}
