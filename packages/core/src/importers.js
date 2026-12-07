import { emptyRequest } from './load.js';

// Tokenizer shell sederhana: kutip tunggal/ganda, backslash, dan sambungan baris (\ atau ^ di Windows).
function shellWords(s) {
  const out = [];
  let cur = '', quote = null, has = false;
  s = s.replace(/\\\r?\n/g, ' ').replace(/\^\r?\n/g, ' ');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quote) {
      if (c === quote) quote = null;
      else if (c === '\\' && quote === '"' && i + 1 < s.length) cur += s[++i];
      else cur += c;
    } else if (c === '"' || c === "'") { quote = c; has = true; }
    else if (c === '\\' && i + 1 < s.length) { cur += s[++i]; has = true; }
    else if (/\s/.test(c)) { if (cur || has) out.push(cur); cur = ''; has = false; }
    else { cur += c; has = true; }
  }
  if (cur || has) out.push(cur);
  return out;
}

function bodyTypeFor(headers, body) {
  const ct = Object.entries(headers).find(([k]) => k.toLowerCase() === 'content-type')?.[1] ?? '';
  if (ct.includes('json')) return 'json';
  if (ct.includes('x-www-form-urlencoded')) return 'form';
  if (!body) return 'none';
  try { JSON.parse(body); return 'json'; } catch { return 'raw'; }
}

export function fromCurl(text) {
  const w = shellWords(text.trim());
  if (!/^curl(\.exe)?$/i.test(w[0] ?? '')) throw new Error('Perintah harus diawali "curl"');
  const r = emptyRequest();
  r.url = '';
  const data = [];
  let method = null;
  for (let i = 1; i < w.length; i++) {
    const a = w[i];
    const next = () => w[++i] ?? '';
    if (a === '-X' || a === '--request') method = next();
    else if (a === '-H' || a === '--header') {
      const h = next(), idx = h.indexOf(':');
      if (idx > 0) r.headers[h.slice(0, idx).trim()] = h.slice(idx + 1).trim();
    } else if (['-d', '--data', '--data-raw', '--data-binary', '--data-ascii', '--data-urlencode'].includes(a)) data.push(next());
    else if (a === '-u' || a === '--user') {
      const [username, ...p] = next().split(':');
      r.auth = { type: 'basic', username, password: p.join(':') };
    } else if (a === '--url') r.url = next();
    else if (['-A', '--user-agent'].includes(a)) r.headers['User-Agent'] = next();
    else if (['-b', '--cookie'].includes(a)) r.headers.Cookie = next();
    else if (['-o', '--output', '-m', '--max-time', '--connect-timeout', '-w', '--write-out'].includes(a)) next();
    else if (!a.startsWith('-') && !r.url) r.url = a;
  }
  if (!r.url) throw new Error('URL tidak ditemukan di perintah cURL');
  r.body = data.join('&');
  r.method = (method || (data.length ? 'POST' : 'GET')).toUpperCase();
  r.bodyType = bodyTypeFor(r.headers, r.body);
  const auth = Object.entries(r.headers).find(([k]) => k.toLowerCase() === 'authorization');
  if (auth && /^bearer /i.test(auth[1])) { r.auth = { type: 'bearer', token: auth[1].slice(7) }; delete r.headers[auth[0]]; }
  r.name = `${r.method} ${safePath(r.url)}`;
  return [r];
}

const safePath = (u) => { try { return new URL(u).pathname; } catch { return u; } };
const STATIC = /\.(js|css|png|jpe?g|gif|svg|webp|ico|woff2?|ttf|map)(\?|$)/i;
const SKIP_HEADERS = /^(:|content-length$|host$|connection$|accept-encoding$|cookie$)/i;

export function fromHar(json) {
  const entries = json?.log?.entries;
  if (!Array.isArray(entries)) throw new Error('Bukan file HAR');
  return entries
    .filter((e) => !STATIC.test(e.request.url) && (!e._resourceType || ['xhr', 'fetch', 'document'].includes(e._resourceType)))
    .map((e) => {
      const r = emptyRequest();
      r.method = e.request.method;
      r.url = e.request.url;
      for (const h of e.request.headers ?? []) if (!SKIP_HEADERS.test(h.name)) r.headers[h.name] = h.value;
      r.body = e.request.postData?.text ?? '';
      r.bodyType = bodyTypeFor(r.headers, r.body);
      r.name = `${r.method} ${safePath(r.url)}`;
      return r;
    });
}

export function fromPostman(json) {
  if (!json?.item) throw new Error('Bukan Postman collection v2.1');
  const out = [];
  const walk = (items, parentAuth) => {
    for (const it of items) {
      if (it.item) { walk(it.item, it.auth ?? parentAuth); continue; }
      const req = it.request;
      if (!req) continue;
      const r = emptyRequest();
      r.name = it.name || 'Request';
      r.method = (req.method || 'GET').toUpperCase();
      r.url = typeof req.url === 'string' ? req.url : req.url?.raw ?? '';
      for (const h of req.header ?? []) if (!h.disabled) r.headers[h.key] = h.value;
      const b = req.body;
      if (b?.mode === 'raw') { r.body = b.raw ?? ''; r.bodyType = b.options?.raw?.language === 'json' ? 'json' : bodyTypeFor(r.headers, r.body); }
      else if (b?.mode === 'urlencoded') { r.body = (b.urlencoded ?? []).filter((x) => !x.disabled).map((x) => `${encodeURIComponent(x.key)}=${encodeURIComponent(x.value ?? '')}`).join('&'); r.bodyType = 'form'; }
      else if (b?.mode === 'formdata') { r.body = (b.formdata ?? []).filter((x) => !x.disabled && x.type !== 'file').map((x) => `${encodeURIComponent(x.key)}=${encodeURIComponent(x.value ?? '')}`).join('&'); r.bodyType = 'form'; }
      const auth = req.auth ?? parentAuth;
      const get = (k) => (auth?.[auth?.type] ?? []).find((x) => x.key === k)?.value;
      if (auth?.type === 'bearer') r.auth = { type: 'bearer', token: get('token') ?? '' };
      if (auth?.type === 'basic') r.auth = { type: 'basic', username: get('username') ?? '', password: get('password') ?? '' };
      if (auth?.type === 'apikey') r.auth = { type: 'apikey', key: get('key') ?? '', value: get('value') ?? '' };
      out.push(r);
    }
  };
  walk(json.item, json.auth);
  return out;
}

export function fromOpenApi(json) {
  if (!json?.openapi || !json.paths) throw new Error('Bukan dokumen OpenAPI 3');
  const base = (json.servers?.[0]?.url ?? 'https://').replace(/\/$/, '');
  const out = [];
  for (const [path, ops] of Object.entries(json.paths)) {
    for (const m of ['get', 'post', 'put', 'patch', 'delete']) {
      const op = ops[m];
      if (!op) continue;
      const r = emptyRequest();
      r.method = m.toUpperCase();
      r.url = base + path.replace(/\{(\w+)\}/g, '{{$1}}');
      r.name = op.operationId || op.summary || `${r.method} ${path}`;
      const jsonBody = op.requestBody?.content?.['application/json'];
      if (jsonBody) {
        const ex = jsonBody.example ?? Object.values(jsonBody.examples ?? {})[0]?.value ?? jsonBody.schema?.example ?? {};
        r.body = JSON.stringify(ex, null, 2);
        r.bodyType = 'json';
      }
      out.push(r);
    }
  }
  return out;
}

// Deteksi otomatis dari teks yang ditempel/diunggah.
export function importRequests(text) {
  const t = text.trim();
  if (/^curl(\.exe)?\s/i.test(t)) return { source: 'cURL', requests: fromCurl(t) };
  let json;
  try { json = JSON.parse(t); } catch { throw new Error('Format tidak dikenali. Gunakan cURL, Postman v2.1, OpenAPI 3 (JSON), atau HAR.'); }
  if (json.log?.entries) return { source: 'HAR', requests: fromHar(json) };
  if (json.openapi) return { source: 'OpenAPI', requests: fromOpenApi(json) };
  if (json.item) return { source: 'Postman', requests: fromPostman(json) };
  throw new Error('JSON tidak dikenali sebagai Postman, OpenAPI, atau HAR.');
}
