import { PRESETS, emptyRequest, withQuery } from './load.js';

// Rencana load test sebagai teks biasa, supaya pengguna tidak perlu mengisi banyak kolom form.
// Bentuknya mirip file .http:
//   POST https://staging.contoh.id/api/login      <- satu request: METHOD URL (atau URL saja = GET)
//   Content-Type: application/json                <- header "Nama: nilai"
//   ambil token = data.token                      <- simpan nilai respons untuk request berikutnya ({{token}})
//   {"email": "qa@contoh.id"}                     <- baris lain = body
//   20 user selama 2 menit                        <- pengaturan beban boleh ditulis seperti kalimat
//   p95 < 500ms, gagal < 1%, jeda 1s, pola load, iterasi 100, tahap 30s 10

const METHOD = /^(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\s+(\S+)\s*$/i;
const URL_ONLY = /^https?:\/\/\S+$/i;
const HEADER = /^([A-Za-z0-9][A-Za-z0-9_-]*)\s*:\s*(.*)$/;
const UNIT = { jam: 3600, j: 3600, h: 3600, menit: 60, mnt: 60, m: 60, detik: 1, dtk: 1, d: 1, s: 1, ms: 0.001 };
const SET_START = /^(\d+\s*(vus?|users?|pengguna|iterasi|iterations?|kali)\b|(vus?|users?|pengguna|iterasi|iterations?|durasi|selama|waktu|duration|pola|preset|p95|gagal|error|errors|jeda|sleep|tahap|stage|naik|ramp)\b)/;
// Kata yang mengakhiri nilai durasi di baris yang sama, misalnya "selama 2 menit 20 user".
const KEYS = String.raw`pola|preset|p95|gagal|errors?|jeda|sleep|naik|ramp|vus?|users?|pengguna|iterasi|iterations?|dan|\d+\s*(?:vus?|users?|pengguna|iterasi|kali)`;

// "1m30s", "2 menit", "1,5 jam", "90" (detik). null kalau tidak ada angka.
export function parseDuration(t) {
  let total = 0, any = false;
  for (const [, n, u] of String(t).matchAll(/(\d+(?:[.,]\d+)?)\s*(jam|menit|mnt|detik|dtk|ms|h|m|s|j|d)?(?![a-z])/gi)) {
    total += parseFloat(n.replace(',', '.')) * UNIT[(u || 's').toLowerCase()];
    any = true;
  }
  return any ? total : null;
}

export function formatDuration(s) {
  s = Math.round(Number(s) || 0);
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  return [h && `${h}h`, m && `${m}m`, (r || !(h || m)) && `${r}s`].filter(Boolean).join('');
}

const num = (v) => parseFloat(String(v).replace(',', '.'));

// Satu baris pengaturan, boleh berisi beberapa sekaligus. null kalau bukan baris pengaturan.
function settings(line) {
  const l = line.toLowerCase().replace(/\s+/g, ' ').trim();
  if (!SET_START.test(l)) return null;
  const out = {};
  let m;
  if ((m = /^(?:tahap|stage)\s*[:=]?\s*(.+?)\s+(?:ke\s+)?(\d+)(?:\s*(?:vus?|users?|pengguna))?$/.exec(l))) {
    const d = parseDuration(m[1]);
    return d ? { stage: { duration: Math.round(d), target: Number(m[2]) } } : null;
  }
  if ((m = /\b(\d+)\s*(?:vus?|users?|pengguna)\b/.exec(l) || /\b(?:vus?|users?|pengguna)\s*[:=]?\s*(\d+)/.exec(l))) out.vus = Number(m[1]);
  if ((m = /\b(\d+)\s*(?:iterasi|iterations?|kali)\b/.exec(l) || /\b(?:iterasi|iterations?)\s*[:=]?\s*(\d+)/.exec(l))) out.iterations = Number(m[1]);
  const until = `(.+?)(?=\\s*[,;]|\\s*\\b(?:${KEYS})\\b|$)`;
  if ((m = new RegExp(`\\b(?:durasi|selama|waktu|duration)\\s*[:=]?\\s*${until}`).exec(l))) out.duration = parseDuration(m[1]);
  if ((m = new RegExp(`\\b(?:naik|ramp)\\s*[:=]?\\s*${until}`).exec(l))) out.ramp = parseDuration(m[1]);
  if ((m = /\b(?:pola|preset)\s*[:=]?\s*([a-z]+)/.exec(l))) out.preset = m[1];
  if ((m = /\bp95\s*[:=<]*\s*(\d+(?:[.,]\d+)?)\s*(ms|s|detik|dtk)?/.exec(l))) out.p95 = Math.round(num(m[1]) * (m[2] && m[2] !== 'ms' ? 1000 : 1));
  if ((m = /\b(?:gagal|errors?)\s*[:=<]*\s*(\d+(?:[.,]\d+)?)/.exec(l))) out.errorRate = num(m[1]);
  if ((m = /\b(?:jeda|sleep)\s*[:=]?\s*(\d+(?:[.,]\d+)?\s*(?:ms|detik|dtk|s)?)/.exec(l))) out.sleep = parseDuration(m[1]);
  return Object.keys(out).length ? out : null;
}

function bodyType(headers, body) {
  if (!body) return 'none';
  const ct = Object.entries(headers).find(([k]) => k.toLowerCase() === 'content-type')?.[1] ?? '';
  if (ct.includes('json')) return 'json';
  if (ct.includes('x-www-form-urlencoded')) return 'form';
  try { JSON.parse(body.replace(/\{\{\s*[\w.-]+\s*\}\}/g, '0')); return 'json'; } catch { return 'raw'; }
}
const autoName = (r) => { try { return `${r.method} ${new URL(r.url).pathname}`; } catch { return `${r.method} ${r.url}`; } };

// Teks -> { cfg, errors: [{ line, msg }], notes: [string] }. cfg null kalau tidak ada request sama sekali.
export function parseLoadText(text) {
  const errors = [], notes = [], requests = [], stages = [], set = {};
  let cur = null, headersDone = false;
  const close = () => {
    if (!cur) return;
    cur.body = cur.body.replace(/\s+$/, '');
    cur.bodyType = bodyType(cur.headers, cur.body);
    if (!cur.name) cur.name = autoName(cur);
    requests.push(cur);
    cur = null;
  };
  String(text ?? '').split(/\r?\n/).forEach((raw, i) => {
    const line = raw.trim(), n = i + 1;
    if (!line) { if (cur && cur.body) cur.body += '\n'; else if (cur) headersDone = true; return; }
    if (/^(#|\/\/)/.test(line)) return;
    let m;
    if ((m = METHOD.exec(line)) || URL_ONLY.test(line)) {
      close();
      cur = { ...emptyRequest(), name: '', method: m ? m[1].toUpperCase() : 'GET', url: m ? m[2] : line };
      headersDone = false;
      return;
    }
    const s = settings(line);
    if (s) {
      close();
      if (s.stage) stages.push(s.stage); else Object.assign(set, s);
      return;
    }
    if (!cur) {
      const load = /\b(user|vus?|pengguna|menit|detik|jam|iterasi|durasi|selama)\b/i.test(line);
      errors.push({ line: n, msg: load ? 'Beban belum terbaca. Tulis jumlahnya dengan angka, misalnya: 5 user selama 1 menit.' : 'Tidak dikenali. Request dimulai dengan METHOD URL, misalnya GET https://staging.contoh.id/' });
      return;
    }
    if ((m = /^(?:ambil|extract)\s+([\w.-]+)\s*=\s*(\S+)$/i.exec(line))) { cur.extract[m[1]] = m[2]; return; }
    if ((m = /^bearer\s+(.+)$/i.exec(line))) { cur.auth = { type: 'bearer', token: m[1] }; return; }
    if ((m = /^basic\s+([^:\s]*):(.*)$/i.exec(line))) { cur.auth = { type: 'basic', username: m[1], password: m[2] }; return; }
    if ((m = /^nama\s+(.+)$/i.exec(line))) { cur.name = m[1]; return; }
    if (!cur.body && !headersDone && (m = HEADER.exec(line)) && !/^https?$/i.test(m[1])) { cur.headers[m[1]] = m[2]; return; }
    cur.body += (cur.body ? '\n' : '') + raw.replace(/\s+$/, '');
  });
  close();
  if (!requests.length) return { cfg: null, errors: errors.length ? errors : [{ line: 0, msg: 'Belum ada request. Tulis misalnya: GET https://staging.contoh.id/' }], notes };

  const vus = Math.max(1, set.vus ?? 10);
  const cfg = { requests, vus, thresholds: { p95: set.p95, errorRate: set.errorRate }, sleep: set.sleep ?? 1 };
  if (stages.length) Object.assign(cfg, { preset: 'custom', stages });
  else if (set.iterations) Object.assign(cfg, { preset: 'custom', iterations: set.iterations, stages: [] });
  else if (set.preset) {
    if (!PRESETS[set.preset]) errors.push({ line: 0, msg: `Pola "${set.preset}" tidak ada. Pilihan: ${Object.keys(PRESETS).join(', ')}.` });
    const p = PRESETS[set.preset] ? set.preset : 'smoke';
    Object.assign(cfg, { preset: p, stages: PRESETS[p](vus) });
    if (set.duration) notes.push(`Durasi diabaikan karena pola ${p} punya durasi sendiri. Hapus baris pola untuk memakai durasi.`);
  } else if (set.duration) {
    const d = Math.max(1, Math.round(set.duration));
    const ramp = Math.min(d - 1, Math.round(set.ramp ?? Math.min(30, d / 10)));
    Object.assign(cfg, { preset: 'custom', stages: ramp > 0 ? [{ duration: ramp, target: vus }, { duration: d - ramp, target: vus }] : [{ duration: d, target: vus }] });
  } else {
    Object.assign(cfg, { preset: 'smoke', stages: PRESETS.smoke(vus) });
    notes.push('Belum ada durasi, jadi dipakai pola smoke (30 detik). Tambahkan misalnya: selama 2 menit.');
  }
  if (set.iterations && stages.length) notes.push('Iterasi diabaikan karena ada baris tahap.');
  return { cfg, errors, notes };
}

// cfg -> teks. parseLoadText(loadText(cfg)) menghasilkan request dan beban yang sama.
export function loadText(cfg) {
  const out = [];
  for (const r of cfg.requests ?? []) {
    out.push(`${String(r.method || 'GET').toUpperCase()} ${withQuery(r.url, r.query)}`);
    if (r.name && r.name !== autoName({ ...r, url: withQuery(r.url, r.query) })) out.push(`nama ${r.name}`);
    for (const [k, v] of Object.entries(r.headers ?? {})) out.push(`${k}: ${v}`);
    const hasCt = Object.keys(r.headers ?? {}).some((k) => k.toLowerCase() === 'content-type');
    if (r.body && r.bodyType === 'form' && !hasCt) out.push('Content-Type: application/x-www-form-urlencoded');
    if (r.auth?.type === 'bearer') out.push(`bearer ${r.auth.token ?? ''}`);
    if (r.auth?.type === 'basic') out.push(`basic ${r.auth.username ?? ''}:${r.auth.password ?? ''}`);
    if (r.auth?.type === 'apikey' && r.auth.key) out.push(`${r.auth.key}: ${r.auth.value ?? ''}`);
    for (const [k, p] of Object.entries(r.extract ?? {})) if (k && p) out.push(`ambil ${k} = ${p}`);
    if (r.body && r.bodyType !== 'none') out.push(r.body);
    out.push('');
  }
  out.push('# Beban');
  if (cfg.iterations) out.push(`${cfg.vus} user, iterasi ${cfg.iterations}`);
  else if (cfg.preset && cfg.preset !== 'custom' && PRESETS[cfg.preset]) out.push(`${cfg.vus} user, pola ${cfg.preset}`);
  else {
    out.push(`vus ${cfg.vus}`);
    for (const s of cfg.stages ?? []) out.push(`tahap ${formatDuration(s.duration)} ${s.target}`);
  }
  const th = [];
  if (cfg.thresholds?.p95) th.push(`p95 < ${cfg.thresholds.p95}ms`);
  if (cfg.thresholds?.errorRate !== undefined && cfg.thresholds?.errorRate !== '') th.push(`gagal < ${cfg.thresholds.errorRate}%`);
  if (th.length) out.push(th.join(', '));
  out.push(`jeda ${Number(cfg.sleep ?? 1)}s`);
  return out.join('\n') + '\n';
}
