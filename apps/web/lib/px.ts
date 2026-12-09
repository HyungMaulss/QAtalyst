import http from 'node:http';
import https from 'node:https';
import dns from 'node:dns';
import net from 'node:net';
import zlib from 'node:zlib';
import { Readable } from 'node:stream';
import { recorderScript } from '@qatalyst/core';
import { proxyOrigin, verifyToken } from './pxtoken';

// Proxy recorder. Berjalan di domain terpisah (PROXY_ORIGIN) supaya skrip situs yang direkam tidak bisa
// menyentuh sesi QAtalyst. Path asli dipertahankan (/login tetap /login) agar router SPA tetap jalan.
// Origin situs utama disimpan di cookie __qat_o; origin lain lewat /__px/<proto>/<host>/<path>.
const TOK = '__qat_t', ORI = '__qat_o', PRE = '/__px/';
const MAX_BODY = 10 * 1048576, MAX_DOC = 8 * 1048576;
// Host internal yang sengaja diizinkan (mis. staging di jaringan kantor saat self-host), dipisah koma.
export const ALLOW = new Set((process.env.PROXY_ALLOW_PRIVATE ?? '').split(',').map((h) => h.trim().toLowerCase()).filter(Boolean));

export function privateIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127);
  }
  const x = ip.toLowerCase();
  if (x.startsWith('::ffff:')) return privateIp(x.slice(7));
  return x === '::' || x === '::1' || /^f[cd]/.test(x) || /^fe[89ab]/.test(x);
}
// Cek IP saat koneksi dibuat (bukan sebelum), jadi DNS rebinding tidak bisa membelokkan ke jaringan internal.
export const lookupFor = (allow: boolean) => ((host: string, opts: any, cb: any) => dns.lookup(host, { ...opts, all: true }, (err, list: any) => {
  if (err) return cb(err);
  if (!allow && (list as dns.LookupAddress[]).some((a) => privateIp(a.address))) return cb(Object.assign(new Error('blocked'), { code: 'EQATBLOCKED' }));
  if (opts?.all) cb(null, list); else cb(null, list[0].address, list[0].family);
})) as net.LookupFunction;

const cookiesOf = (h: string | null) => Object.fromEntries((h ?? '').split(/;\s*/).filter(Boolean).map((c) => { const i = c.indexOf('='); return [c.slice(0, i), c.slice(i + 1)]; }));
const secure = () => proxyOrigin()!.protocol === 'https:';
// Partitioned + SameSite=None: cookie tetap terkirim di iframe walau domain proxy beda situs dengan QAtalyst.
const attrs = () => (secure() ? '; Secure; SameSite=None; Partitioned' : '; SameSite=Lax');
const setCk = (name: string, value: string, maxAge: number) => `${name}=${value}; Path=/; HttpOnly; Max-Age=${maxAge}${attrs()}`;

function page(status: number, title: string, text: string) {
  const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
  return new Response(`<!DOCTYPE html><html lang="id"><meta charset="utf-8"><title>${esc(title)}</title><body style="font:16px system-ui,sans-serif;color:#083209;background:#EFFBEA;display:grid;place-items:center;min-height:90vh;margin:0;text-align:center;padding:24px"><div style="max-width:440px"><h1 style="font-size:20px">${esc(title)}</h1><p>${esc(text)}</p></div></body></html>`,
    { status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
}

const pathOf = (x: URL) => x.pathname + x.search + x.hash;
// URL situs utama jadi path biasa; origin lain lewat prefiks /__px/.
function toProxy(x: URL, main: string) {
  if (x.origin === main) return pathOf(x);
  if (x.host === proxyOrigin()!.host) return pathOf(x);
  return `${PRE}${x.protocol.slice(0, -1)}/${x.host}${pathOf(x)}`;
}
// Untuk aset: URL relatif dibiarkan, yang absolut/berawalan "/" dipetakan.
function mapAsset(u: string, base: URL, main: string) {
  if (!/^(https?:)?\/\/|^\//i.test(u)) return u;
  try { const x = new URL(u, base); return /^https?:$/.test(x.protocol) ? toProxy(x, main) : u; } catch { return u; }
}
const rewriteCss = (css: string, base: URL, main: string) =>
  css.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/gi, (m, q, u) => { const r = mapAsset(u.trim(), base, main); return r === u.trim() ? m : `url(${q}${r}${q})`; });

function rewriteHtml(html: string, base: URL, main: string, inject: boolean) {
  html = html.replace(/<meta[^>]+http-equiv\s*=\s*["']?content-security-policy[^>]*>/gi, '');
  // Stylesheet dan skrip dari origin situs dimuat lewat proxy (font dan modul butuh origin yang sama).
  html = html.replace(/<(link|script|base)\b[^>]*>/gi, (tag) => tag
    .replace(/\s(href|src)\s*=\s*(["'])(.*?)\2/i, (m, a, q, v) => ` ${a}=${q}${mapAsset(v, base, main)}${q}`)
    .replace(/^<link\b([^>]*?)\sintegrity\s*=\s*(["']).*?\2/i, '<link$1'));
  // Form dengan action absolut ke situs asli harus tetap lewat proxy, termasuk yang dikirim lewat form.submit().
  html = html.replace(/<form\b[^>]*>/gi, (tag) => tag.replace(/\saction\s*=\s*(["'])(.*?)\1/i, (m, q, v) => ` action=${q}${mapAsset(v, base, main)}${q}`));
  html = rewriteCss(html, base, main);
  if (!inject) return html;
  const tag = `<script>${shim(main)}</script>`;
  return /<head[^>]*>/i.test(html) ? html.replace(/<head[^>]*>/i, (m) => m + tag) : tag + html;
}

// Disisipkan paling awal: memetakan fetch/XHR/navigasi ke proxy, lalu menjalankan recorder dengan alamat asli.
function shim(main: string) {
  return `(function(){
var MAIN=${JSON.stringify(main)},PRE=${JSON.stringify(PRE)},HERE=location.origin;
function map(u){var x;try{x=new URL(String(u),location.href)}catch(e){return u}
if(!/^https?:$/.test(x.protocol)||x.origin===HERE)return u;
var p=x.pathname+x.search+x.hash;return x.origin===MAIN?p:PRE+x.protocol.slice(0,-1)+'/'+x.host+p}
function real(){return MAIN+location.pathname+location.search+location.hash}
function say(m){if(parent!==window)parent.postMessage(Object.assign({qat:true},m),'*')}
var f=window.fetch;window.fetch=function(i,o){if(typeof i==='string'||i instanceof URL)i=map(i);else if(i&&i.url){var m=map(i.url);if(m!==i.url)i=new Request(m,i)}return f.call(this,i,o)};
var xo=XMLHttpRequest.prototype.open;XMLHttpRequest.prototype.open=function(m,u){arguments[1]=map(u);return xo.apply(this,arguments)};
if(window.EventSource){var ES=window.EventSource;window.EventSource=function(u,c){return new ES(map(u),c)};window.EventSource.prototype=ES.prototype}
if(navigator.sendBeacon){var sb=navigator.sendBeacon.bind(navigator);navigator.sendBeacon=function(u,d){return sb(map(u),d)}}
function abs(u){try{return new URL(String(u),real()).href}catch(e){return ''}}
window.open=function(u,t){if(!u)return null;if(/^_(self|top|parent)$/.test(t||''))location.assign(map(u));else say({type:'newtab',url:abs(u)});return null};
window.close=function(){say({type:'closetab'})};
var fsub=HTMLFormElement.prototype.submit;HTMLFormElement.prototype.submit=function(){fix(this,'action');return fsub.call(this)};
var aclk=HTMLAnchorElement.prototype.click;HTMLAnchorElement.prototype.click=function(){if(!this.isConnected){if(this.hasAttribute('download'))return dl(this);if(this.target==='_blank'&&this.href){say({type:'newtab',url:abs(this.getAttribute('href'))});return}}return aclk.call(this)};
function dl(a){dl0(a);return aclk.call(a)}
// Unduhan dari server ditandai proxy dengan cookie __qat_dl; halaman tidak berpindah, jadi dicek setelah navigasi dimulai.
function dlpoll(){var n=0,t=setInterval(function(){var m=/(?:^|; )__qat_dl=([^;]*)/.exec(document.cookie);if(m){clearInterval(t);cd.set.call(document,'__qat_dl=; Path=/; Max-Age=0'+(location.protocol==='https:'?'; Secure; SameSite=None; Partitioned':''));say({type:'download',name:decodeURIComponent(m[1])})}else if(++n>100)clearInterval(t)},300)}
var cd=Object.getOwnPropertyDescriptor(Document.prototype,'cookie');if(cd&&cd.set)Object.defineProperty(document,'cookie',{configurable:true,get:function(){return cd.get.call(document)},set:function(v){cd.set.call(document,String(v).replace(/;\s*domain=[^;]*/ig,''))}});
if(navigator.serviceWorker)navigator.serviceWorker.register=function(){return Promise.reject(new Error('Service worker dimatikan di recorder'))};
['pushState','replaceState'].forEach(function(k){var o=history[k];history[k]=function(s,t,u){var r=o.call(this,s,t,u==null?u:map(u));say({type:'nav',path:real()});return r}});
addEventListener('popstate',function(){say({type:'nav',path:real()})});
addEventListener('beforeunload',function(){say({type:'loading'});dlpoll()});
document.addEventListener('DOMContentLoaded',function(){say({type:'loaded',title:document.title})});
// Tab yang dipilih lagi menegaskan situsnya, karena tab lain bisa sudah pindah ke situs berbeda.
addEventListener('message',function(e){if(e.source===parent&&e.data&&e.data.qat===true&&e.data.type==='focus')f.call(window,'/__qat/origin?o='+encodeURIComponent(MAIN),{credentials:'same-origin'})});
// Dipetakan saat event selesai (bubble di window), jadi recorder dan router situs tetap melihat href asli.
function fix(el,attr){var v=el.getAttribute(attr);if(v==null)return;var m=map(v);if(m!==v){el.setAttribute(attr,m);setTimeout(function(){el.setAttribute(attr,v)})}if(el.target&&el.target!=='_self'){var t=el.target;el.target='_self';setTimeout(function(){el.target=t})}}
addEventListener('click',function(e){if(e.defaultPrevented)return;var a=e.target&&e.target.closest&&e.target.closest('a[href],area[href]');if(!a)return;
if(a.hasAttribute('download')){dl0(a);fix(a,'href');return}
if(a.target==='_blank'&&!/^(javascript|mailto|tel):/i.test(a.getAttribute('href'))){e.preventDefault();say({type:'newtab',url:abs(a.getAttribute('href'))});return}
fix(a,'href')});
function dl0(a){var h=a.getAttribute('href')||'';say({type:'download',name:a.getAttribute('download')||decodeURIComponent(h.split(/[?#]/)[0].split('/').pop()||'unduhan')})}
addEventListener('submit',function(e){if(!e.defaultPrevented&&e.target.getAttribute)fix(e.target,'action')});
var io={post:function(m){if(m.type==='nav')m=Object.assign({},m,{path:real()});say(m)},listen:function(fn){addEventListener('message',function(e){if(e.source===parent&&e.data&&e.data.qat===true)fn(e.data)})}};
(${recorderScript.toString()})(io);
})();`;
}

function upstream(url: URL, method: string, headers: Record<string, string>, body?: Buffer) {
  return new Promise<http.IncomingMessage>((resolve, reject) => {
    const host = url.hostname.replace(/^\[|\]$/g, '').toLowerCase(), allow = ALLOW.has(host);
    if (!allow && net.isIP(host) && privateIp(host)) { reject(Object.assign(new Error('blocked'), { code: 'EQATBLOCKED' })); return; }
    const r = (url.protocol === 'https:' ? https : http).request(url, { method, headers, lookup: lookupFor(allow), timeout: 25000 }, resolve);
    r.on('timeout', () => r.destroy(Object.assign(new Error('timeout'), { code: 'ETIMEDOUT' })));
    r.on('error', reject);
    r.end(body);
  });
}

const DROP_REQ = /^(host|connection|keep-alive|transfer-encoding|upgrade|te|trailer|proxy-.*|content-length|accept-encoding|cookie|origin|referer|forwarded|via|x-forwarded-.*|x-real-ip|x-vercel-.*|x-middleware-.*|x-invoke-.*|x-matched-path|cdn-loop|cf-.*)$/;
const DROP_RES = /^(content-security-policy.*|x-frame-options|strict-transport-security|content-encoding|content-length|transfer-encoding|connection|keep-alive|set-cookie|location|alt-svc|report-to|nel|cross-origin-.*|permissions-policy|clear-site-data|public-key-pins|expect-ct)$/;

function rewriteSetCookie(sc: string) {
  const [nv, ...rest] = sc.split(';');
  const name = nv.slice(0, nv.indexOf('=')).trim();
  if (!name || name.startsWith('__qat_')) return null;
  const keep = rest.map((a) => a.trim()).filter((a) => a && !/^(domain|samesite|secure|partitioned)\b/i.test(a));
  return nv.trim() + (keep.length ? '; ' + keep.join('; ') : '') + attrs();
}

function decoder(enc: string | undefined) {
  if (enc === 'gzip' || enc === 'x-gzip') return zlib.createGunzip();
  if (enc === 'deflate') return zlib.createInflate();
  if (enc === 'br') return zlib.createBrotliDecompress();
  return null;
}
async function readAll(s: NodeJS.ReadableStream, max: number) {
  const parts: Buffer[] = [];
  let n = 0;
  for await (const c of s as AsyncIterable<Buffer>) { n += c.length; if (n > max) throw Object.assign(new Error('too big'), { code: 'ETOOBIG' }); parts.push(c); }
  return Buffer.concat(parts);
}
function text(buf: Buffer, ct: string) {
  const cs = /charset=([^;]+)/i.exec(ct)?.[1]?.trim() || /<meta[^>]+charset=["']?([\w-]+)/i.exec(buf.subarray(0, 4096).toString('latin1'))?.[1] || 'utf-8';
  try { return new TextDecoder(cs).decode(buf); } catch { return buf.toString('utf8'); }
}

function start(u: URL, ck: Record<string, string>) {
  const t = u.searchParams.get('t');
  if (!verifyToken(t)) return page(403, 'Sesi recorder tidak valid', 'Buka lagi situsnya dari recorder QAtalyst.');
  let target: URL;
  try { target = new URL(u.searchParams.get('u') ?? ''); } catch { return page(400, 'Alamat tidak valid', 'Periksa lagi alamat yang kamu ketik.'); }
  if (!/^https?:$/.test(target.protocol)) return page(400, 'Alamat tidak valid', 'Hanya alamat http dan https yang bisa dibuka.');
  const h = new Headers({ location: pathOf(target), 'cache-control': 'no-store' });
  h.append('set-cookie', setCk(TOK, t!, 8 * 3600));
  h.append('set-cookie', setCk(ORI, encodeURIComponent(target.origin), 8 * 3600));
  // Situs berbeda dari sesi sebelumnya: buang cookie situs lama supaya tidak ikut terkirim.
  // fresh=1 (putar ulang dari awal): mulai seperti browser baru, tanpa cookie login sebelumnya.
  if (u.searchParams.get('fresh') || decodeURIComponent(ck[ORI] ?? '') !== target.origin) {
    for (const k of Object.keys(ck)) if (!k.startsWith('__qat_')) h.append('set-cookie', `${k}=; Path=/; Max-Age=0${attrs()}`);
  }
  return new Response(null, { status: 302, headers: h });
}

export async function handle(req: Request) {
  const px = proxyOrigin();
  const host = req.headers.get('x-forwarded-host') ?? req.headers.get('host');
  if (!px || host !== px.host) return new Response('Not found', { status: 404 });
  const u = new URL(req.url);
  let path = u.pathname.replace(/^\/pxh(?=\/|$)/, '') || '/';
  const ck = cookiesOf(req.headers.get('cookie'));
  if (path === '/__qat/start') return start(u, ck);
  if (path === '/__qat/origin') {
    const o = u.searchParams.get('o') ?? '';
    if (!verifyToken(ck[TOK]) || !/^https?:\/\/[^/]+$/.test(o)) return new Response(null, { status: 403 });
    return new Response(null, { status: 204, headers: { 'set-cookie': setCk(ORI, encodeURIComponent(o), 8 * 3600), 'cache-control': 'no-store' } });
  }

  const dest = req.headers.get('sec-fetch-dest');
  // Navigasi halaman (termasuk POST form). Sec-Fetch-Dest tidak dikirim di http biasa, jadi Accept jadi cadangan.
  const isDoc = dest ? dest === 'iframe' || dest === 'document' : /^text\/html/.test(req.headers.get('accept') ?? '');
  if (!verifyToken(ck[TOK])) return isDoc ? page(403, 'Sesi recorder berakhir', 'Buka lagi situsnya dari recorder QAtalyst.') : new Response('Forbidden', { status: 403 });
  const main = decodeURIComponent(ck[ORI] ?? '');
  let origin = main;
  if (path.startsWith(PRE)) {
    const m = path.slice(PRE.length).match(/^(https?)\/([^/]+)(\/.*)?$/);
    if (!m) return new Response('Bad request', { status: 400 });
    origin = `${m[1]}://${m[2]}`;
    path = m[3] || '/';
    // Halaman (bukan aset) di origin lain menjadi situs utama, lalu kembali ke bentuk path asli.
    if (isDoc) {
      const h = new Headers({ location: path + u.search, 'cache-control': 'no-store' });
      h.append('set-cookie', setCk(ORI, encodeURIComponent(origin), 8 * 3600));
      return new Response(null, { status: 307, headers: h });
    }
  }
  if (!/^https?:\/\/[^/]+$/.test(origin)) return page(400, 'Situs belum dipilih', 'Ketik alamat situs di recorder QAtalyst.');
  const target = new URL(path + u.search, origin);

  const headers: Record<string, string> = { 'accept-encoding': 'gzip, deflate, br' };
  req.headers.forEach((v, k) => { if (!DROP_REQ.test(k) && !k.startsWith('sec-fetch-')) headers[k] = v; });
  const fwd = Object.entries(ck).filter(([k]) => !k.startsWith('__qat_')).map(([k, v]) => `${k}=${v}`).join('; ');
  if (fwd && origin === main) headers.cookie = fwd;
  const ref = req.headers.get('referer');
  if (ref) { try { const r = new URL(ref); headers.referer = main + pathOf(r).replace(/#.*/, ''); } catch { /* abaikan */ } }
  if (req.headers.get('origin')) headers.origin = origin;

  let body: Buffer | undefined;
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    if (Number(req.headers.get('content-length') ?? 0) > MAX_BODY) return new Response('Payload too large', { status: 413 });
    body = Buffer.from(await req.arrayBuffer());
    headers['content-length'] = String(body.length);
  }

  let res: http.IncomingMessage;
  try { res = await upstream(target, req.method, headers, body); } catch (e: any) {
    const why = e.code === 'EQATBLOCKED' ? 'Alamat lokal dan jaringan internal tidak bisa dibuka lewat recorder. Pakai Impor proyek untuk aplikasi lokal.'
      : e.code === 'ENOTFOUND' ? `Domain ${target.hostname} tidak ditemukan.`
        : e.code === 'ETIMEDOUT' ? `${target.hostname} tidak merespons dalam 25 detik.`
          : `Gagal menghubungi ${target.hostname} (${e.code ?? e.message}).`;
    return isDoc ? page(502, 'Situs tidak bisa dibuka', why) : new Response(why, { status: 502 });
  }

  const out = new Headers();
  for (const [k, v] of Object.entries(res.headers)) if (v != null && !DROP_RES.test(k)) out.set(k, Array.isArray(v) ? v.join(', ') : v);
  for (const sc of res.headers['set-cookie'] ?? []) { const r = origin === main ? rewriteSetCookie(sc) : null; if (r) out.append('set-cookie', r); }
  if (res.headers.location) { try { out.set('location', toProxy(new URL(res.headers.location, target), main)); } catch { out.set('location', res.headers.location); } }

  const status = res.statusCode ?? 502;
  const cdisp = String(res.headers['content-disposition'] ?? '');
  if (isDoc && /^\s*attachment/i.test(cdisp)) {
    const name = /filename\*\s*=\s*[^']*''([^;]+)/i.exec(cdisp)?.[1] ?? /filename\s*=\s*"?([^";]+)"?/i.exec(cdisp)?.[1] ?? target.pathname.split('/').pop() ?? 'unduhan';
    let fn = name; try { fn = decodeURIComponent(name); } catch { /* biarkan */ }
    out.append('set-cookie', `__qat_dl=${encodeURIComponent(fn.trim())}; Path=/; Max-Age=60${attrs()}`);
  }
  if (req.method === 'HEAD' || status === 204 || status === 304) { res.resume(); return new Response(null, { status, headers: out }); }
  const dec = decoder(res.headers['content-encoding']);
  const stream: NodeJS.ReadableStream = dec ? res.pipe(dec) : res;
  const ct = String(res.headers['content-type'] ?? '');
  const isHtml = /text\/html|application\/xhtml/i.test(ct), isCss = /text\/css/i.test(ct);
  if (isHtml || isCss) {
    let buf: Buffer;
    try { buf = await readAll(stream, MAX_DOC); } catch { return page(502, 'Halaman terlalu besar', 'Halaman lebih dari 8 MB tidak bisa dibuka lewat recorder.'); }
    const t = text(buf, ct);
    out.set('content-type', `${isHtml ? 'text/html' : 'text/css'}; charset=utf-8`);
    return new Response(isHtml ? rewriteHtml(t, target, main, isDoc) : rewriteCss(t, target, main), { status, headers: out });
  }
  return new Response(Readable.toWeb(stream as Readable) as ReadableStream, { status, headers: out });
}
