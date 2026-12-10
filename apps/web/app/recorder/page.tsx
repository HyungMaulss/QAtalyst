'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Figure } from '@/components/Motion';
import { unzipSync, strFromU8 } from 'fflate';
import { withRecorder, formatLocator, stepLocator, actionLine, LOCATOR_FORMATS, locatorList, pageObject, locatorsJson, locatorsCsv, envVars, envRef, viewportOf } from '@qatalyst/core';
import { supabase } from '@/lib/supabase/client';
import { Icon, Logo } from '@/components/icons';
import { Bugi, Buddy, bugiSay } from '@/components/Bugi';
import { copyText, download, logActivity, toast, withLoad } from '@/components/ui';
import './recorder.css';

type Loc = { kind: string; value: string; name?: string; score: number; dup?: boolean };
type Step = { id: string; type: string; locators: Loc[]; value: string | null; meta: Record<string, any>; name: string; sel?: number };
type Src = 'latihan' | 'url' | 'impor';
type Draft = { name: string; src: Src; steps: Step[]; fmt: string; showAct: boolean; recent: string[]; secs: number; savedId: string | null; url: string; vp: string };
type Status = 'siap' | 'rec' | 'pause' | 'done';
// Tab di dalam kotak (proxy). n = urutan tab dibuka, jadi nomor tab di skrip uji (0 = tab pertama).
type Tab = { id: number; n: number; src: string; url: string; title: string; k: number };
// Hasil putar ulang per langkah: ok null = dilewati.
type RunRes = { ok: boolean | null; msg?: string };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const PRACTICE = 'toko-salju.test';
const MAX_ZIP = 20 * 1048576;
// ID tetap dari kunci publik di apps/extension/build.mjs; ganti lewat env bila ekstensi terbit di Chrome Web Store.
const EXT_ID = process.env.NEXT_PUBLIC_EXTENSION_ID || 'hdlbpapabndbijgmdhpaldecafkhfofm';
const DEF: Draft = { name: 'Sesi baru', src: 'latihan', steps: [], fmt: 'pw', showAct: false, recent: [], secs: 0, savedId: null, url: '', vp: '1366x768' };
// Ukuran layar seperti mode perangkat di DevTools. 'fit' = selebar kotak.
const VPS: [string, string][] = [['1920x1080', 'Desktop'], ['1366x768', 'Laptop'], ['768x1024', 'Tablet'], ['390x844', 'HP']];
const ZOOMS: [number, string][] = [[0, 'Pas'], [0.5, '50%'], [0.75, '75%'], [1, '100%']];
const vpText = (v: string) => v.replace('x', ' × ');
const hostOf = (u: string) => { try { return new URL(u).host; } catch { return u; } };
const originOf = (u: string) => { try { return new URL(u).origin; } catch { return ''; } };
const toPx = (u: string) => { const x = new URL(u); return `/__px/${x.protocol.slice(0, -1)}/${x.host}${x.pathname}${x.search}`; };
const pageText = (s: Step) => {
  const t = Number(s.value) + 1;
  if (s.type === 'switchTab') return s.meta?.newTab ? `Tab baru terbuka (tab ${t})` : `Pindah ke tab ${t}`;
  if (s.type === 'closeTab') return `Tutup tab ${t}`;
  if (s.type === 'download') return `File terunduh: ${s.value}`;
  if (s.type === 'setViewport') return `Ukuran layar ${vpText(s.value ?? '')}`;
  return `Buka ${s.value}`;
};
const ACT: Record<string, string> = { click: 'Klik', fill: 'Isi', press: 'Tekan', select: 'Pilih', check: 'Centang', uncheck: 'Hapus centang', upload: 'Unggah', hover: 'Arahkan', assertText: 'Pastikan teks', assertVisible: 'Pastikan tampil', assertValue: 'Pastikan nilai' };
const STATUS: Record<Status, string> = { siap: 'Siap', rec: 'Merekam', pause: 'Dijeda', done: 'Selesai' };
const uid = () => Math.random().toString(36).slice(2, 10);
// Gulir di dalam daftar saja, supaya halaman tidak melompat menjauh dari situs yang sedang direkam.
const showInList = (el: HTMLElement | null) => {
  const pb = el?.closest('.pb') as HTMLElement | null;
  if (!el || !pb || pb.scrollHeight <= pb.clientHeight) return;
  pb.scrollTo({ top: el.offsetTop - pb.clientHeight / 2 + el.offsetHeight / 2, behavior: 'smooth' });
};
const mmss = (s: number) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
const isCode = (f: string) => f !== 'css' && f !== 'xp';
const MIME: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', svg: 'image/svg+xml', webp: 'image/webp', ico: 'image/x-icon' };

// Dokumen srcdoc memakai URL induk sebagai base, jadi link "#/x" akan membawa iframe pergi. Base about:srcdoc menjaganya di dokumen ini.
const frameDocOf = (html: string) => withRecorder(html).replace(/<head[^>]*>/i, (m) => m + '<base href="about:srcdoc">');

function resolvePath(from: string, rel: string) {
  const out: string[] = [];
  for (const p of (from.includes('/') ? from.slice(0, from.lastIndexOf('/') + 1) : '').concat(rel).split('/')) {
    if (p === '..') out.pop(); else if (p && p !== '.') out.push(p);
  }
  return out.join('/');
}
function b64(u: Uint8Array) {
  let s = '';
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000));
  return btoa(s);
}
// Satu halaman HTML dari ZIP dengan CSS, JS, dan gambar lokal disisipkan (iframe sandbox tidak bisa memuat file relatif).
function buildPage(files: Record<string, Uint8Array>, base: string, path: string) {
  const f = files[base + path];
  const doc = new DOMParser().parseFromString(f ? strFromU8(f) : `<h1>Halaman tidak ditemukan</h1><p>${path.replace(/</g, '&lt;')}</p>`, 'text/html');
  const get = (rel: string | null) => (rel && !/^(data:|https?:|\/\/)/.test(rel) ? files[base + resolvePath(path, rel.split(/[?#]/)[0])] : undefined);
  doc.querySelectorAll('link[rel~=stylesheet][href]').forEach((l) => { const x = get(l.getAttribute('href')); if (x) { const s = doc.createElement('style'); s.textContent = strFromU8(x); l.replaceWith(s); } });
  doc.querySelectorAll('script[src]').forEach((s) => { const x = get(s.getAttribute('src')); if (x) { const n = doc.createElement('script'); n.textContent = strFromU8(x); if ((s as HTMLScriptElement).type) n.type = (s as HTMLScriptElement).type; s.replaceWith(n); } });
  doc.querySelectorAll('img[src]').forEach((im) => { const src = im.getAttribute('src')!; const x = get(src); if (x) im.setAttribute('src', `data:${MIME[src.split('.').pop()!.toLowerCase()] ?? 'application/octet-stream'};base64,${b64(x)}`); });
  return '<!DOCTYPE html>' + doc.documentElement.outerHTML;
}

export default function RecorderPage() {
  const router = useRouter();
  const [d, setD] = useState<Draft>(DEF);
  const [loaded, setLoaded] = useState(false);
  const [status, setStatus] = useState<Status>('siap');
  const [user, setUser] = useState<{ id: string } | null>(null);
  const [practice, setPractice] = useState('');
  const [doc, setDoc] = useState('');
  const [frameKey, setFrameKey] = useState(0);
  const [addr, setAddr] = useState(PRACTICE + '/login');
  const [path, setPath] = useState('/login');
  const [hover, setHover] = useState('');
  const [copied, setCopied] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const [ex, setEx] = useState(false);
  const exRef = useRef<HTMLDivElement>(null);
  const keyRef = useRef<(k: string) => void>(() => {});
  const handleRef = useRef<(m: any) => void>(() => {});
  const port = useRef<any>(null);
  const [ext, setExt] = useState<'cek' | 'ada' | 'tidak'>('cek');
  const [tabOpen, setTabOpen] = useState(false);
  // Proxy recorder: 'ok' = situs dibuka di kotak ini; 'off' = belum diaktifkan admin (pakai ekstensi).
  const [px, setPx] = useState<'cek' | 'ok' | 'off' | 'login' | 'inactive'>('cek');
  const [tabs, setTabs] = useState<Tab[]>([]);
  const [act, setAct] = useState(0);
  const tabsRef = useRef(tabs);
  tabsRef.current = tabs;
  const actRef = useRef(act);
  actRef.current = act;
  const tabSeq = useRef({ id: 0, n: 0 });
  const frames = useRef(new Map<number, HTMLIFrameElement>());
  const [pxOrigin, setPxOrigin] = useState('');
  const pxOn = tabs.length > 0;
  const [dls, setDls] = useState<{ name: string; at: string }[]>([]);
  const [dlOpen, setDlOpen] = useState(false);
  const dlRef = useRef<HTMLDivElement>(null);
  const [vpOpen, setVpOpen] = useState(false);
  const vpRef = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(0);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [cust, setCust] = useState({ w: '', h: '' });
  const areaRef = useRef<HTMLDivElement>(null);
  const tabMsgRef = useRef<(id: number, m: any) => void>(() => {});
  // Putar ulang
  const [running, setRunning] = useState(false);
  const [runRes, setRunRes] = useState<Record<string, RunRes | 'now'>>({});
  const [runAsk, setRunAsk] = useState(false);
  const [env, setEnv] = useState<Record<string, string>>({});
  const runStop = useRef(false);
  const runDls = useRef<string[]>([]);
  const navWait = useRef(false);
  const bus = useRef(new Set<(m: any, tab: number | null) => void>());
  const opsRef = useRef<{ switchTab: (id: number) => void; closeTab: (id: number) => void }>({ switchTab: () => {}, closeTab: () => {} });
  // Proxy sedang mengambil halaman: first = kotak masih kosong (situs baru dibuka).
  const [loading, setLoading] = useState<{ host: string; first: boolean } | null>(null);
  const [slow, setSlow] = useState(false);
  const undo = useRef<Step[][]>([]);
  const frame = useRef<HTMLIFrameElement>(null);
  const pendingGo = useRef<string | null>('/login');
  const imp = useRef<{ files: Record<string, Uint8Array>; base: string; name: string; path: string; hist: string[] } | null>(null);
  const fileIn = useRef<HTMLInputElement>(null);
  const listEnd = useRef<HTMLDivElement>(null);
  const statusRef = useRef(status);
  statusRef.current = status;
  const dRef = useRef(d);
  dRef.current = d;

  // ---------- muat draf & data awal ----------
  useEffect(() => {
    try {
      const saved = { ...DEF, ...JSON.parse(localStorage.getItem('qat_draft') ?? '{}') };
      if (saved.src === 'impor') saved.src = 'latihan'; // file ZIP tidak disimpan di browser
      setD(saved);
      if (saved.src === 'url') { setAddr(saved.url); pendingGo.current = null; }
      setStatus(saved.steps.length ? 'done' : 'siap');
    } catch { /* draf rusak: mulai baru */ }
    setLoaded(true);
    fetch('/latihan/index.html').then((r) => r.text()).then((h) => setPractice(frameDocOf(h))).catch(() => toast('Halaman latihan gagal dimuat. Muat ulang halaman.'));
    supabase().auth.getUser().then(({ data }) => setUser(data.user)).catch(() => {});
  }, []);
  useEffect(() => { if (loaded) localStorage.setItem('qat_draft', JSON.stringify(d)); }, [d, loaded]);
  const patch = useCallback((p: Partial<Draft> | ((x: Draft) => Partial<Draft>)) => setD((x) => ({ ...x, ...(typeof p === 'function' ? p(x) : p) })), []);
  const setSteps = (fn: (s: Step[]) => Step[]) => { undo.current = [...undo.current.slice(-29), dRef.current.steps]; setD((x) => ({ ...x, steps: fn(x.steps) })); };

  // ---------- komunikasi dengan iframe ----------
  const post = (m: object) => frame.current?.contentWindow?.postMessage({ qat: true, ...m }, '*');
  const modeOf = (s: Status) => (s === 'rec' ? 'rec' : s === 'pause' ? 'pause' : 'idle');
  useEffect(() => { post({ type: 'mode', mode: modeOf(status) }); }, [status, act]);
  // Tab ekstensi hanya merekam saat sumber URL dipilih.
  useEffect(() => { port.current?.postMessage({ type: 'mode', mode: d.src === 'url' ? modeOf(status) : 'idle' }); }, [status, d.src, ext]);

  const addGoto = (where: string) => setSteps((s) => {
    const last = [...s].reverse().find((x) => x.type === 'goto');
    return last?.value === where && s[s.length - 1] === last ? s : [...s, { id: uid(), type: 'goto', locators: [], value: where, meta: {}, name: '' }];
  });

  // Ukuran yang dilihat situs saat ini; dicatat sebagai langkah bila berbeda dari langkah ukuran terakhir.
  const vpNow = (v = dRef.current.vp) => (v === 'fit' ? `${box.w}x${box.h}` : v);
  const markVp = (v: string) => setSteps((s) => {
    const last = [...s].reverse().find((x) => x.type === 'setViewport');
    return last?.value === v ? s : [...s, { id: uid(), type: 'setViewport', locators: [], value: v, meta: {}, name: '' }];
  });
  function setVp(v: string) {
    if (v === dRef.current.vp) return;
    patch({ vp: v });
    if (statusRef.current === 'rec') markVp(vpNow(v));
  }

  const loadImport = useCallback((p: string, push = true) => {
    const im = imp.current;
    if (!im) return;
    if (push && im.path !== p) im.hist.push(im.path);
    im.path = p;
    setDoc(frameDocOf(buildPage(im.files, im.base, p)));
    setFrameKey((k) => k + 1);
    setAddr('proyek/' + p);
    if (statusRef.current === 'rec') addGoto('proyek/' + p);
  }, []);

  useEffect(() => {
    // Pesan dari iframe (halaman latihan/impor) dan dari ekstensi (tab URL) diproses sama.
    const handle = (m: any) => {
      if (m.type === 'ready') {
        post({ type: 'mode', mode: modeOf(statusRef.current) });
        if (pendingGo.current && dRef.current.src === 'latihan') { post({ type: 'go', path: pendingGo.current }); pendingGo.current = null; }
      } else if (m.type === 'step') {
        // Halaman hanya mengirim langkah saat mode rec; isian terakhir bisa tiba sesaat setelah Jeda/Selesai ditekan.
        const tn = dRef.current.src === 'url' ? tabsRef.current.find((x) => x.id === actRef.current)?.n ?? 0 : 0;
        setSteps((s) => [...s, { id: uid(), ...m.step, meta: tn ? { ...m.step.meta, tab: tn } : m.step.meta }]);
        requestAnimationFrame(() => showInList(listEnd.current));
      } else if (m.type === 'key') {
        keyRef.current(m.key);
      } else if (m.type === 'hover') {
        setHover(`${m.name} · ${formatLocator(dRef.current.fmt, m.locator) ?? formatLocator('css', m.locator) ?? m.locator.value}`);
      } else if (m.type === 'closed') {
        setTabOpen(false); setHover('');
        setStatus((s) => (s === 'rec' ? 'pause' : s));
        toast('Tab rekaman tertutup. Tekan Enter di kolom alamat untuk membukanya lagi.');
      } else if (m.type === 'error') {
        toast(String(m.text));
      } else if (m.type === 'loading') {
        setLoading((l) => l ?? { host: hostOf(dRef.current.url), first: false });
      } else if (m.type === 'loaded') {
        setLoading(null);
      } else if (m.type === 'nav') {
        if (dRef.current.src === 'url') { setAddr(String(m.path)); patch({ url: String(m.path) }); }
        else if (dRef.current.src === 'latihan') { setPath(m.path); setAddr(PRACTICE + (m.path === '/' ? '/login' : m.path)); }
        else if (imp.current) setAddr(`proyek/${imp.current.path}${m.path !== '/' ? '#' + m.path : ''}`);
      } else if (m.type === 'open') {
        const href = String(m.href);
        if (/^(https?:|mailto:|tel:|\/\/)/i.test(href)) { toast('Link ke situs lain tidak dibuka di sini.'); return; }
        const im = imp.current;
        if (!im) return;
        const p = resolvePath(im.path, href.split(/[?#]/)[0]);
        if (im.files[im.base + p]) loadImport(p); else toast(`File ${p} tidak ada di ZIP.`);
      }
    };
    handleRef.current = handle;
    const on = (e: MessageEvent) => {
      if (e.data?.qat !== true) return;
      let tab: number | null = null;
      frames.current.forEach((el, id) => { if (el.contentWindow === e.source) tab = id; });
      if (tab == null && e.source !== frame.current?.contentWindow) return;
      bus.current.forEach((fn) => fn(e.data, tab));
      // Tab proxy: alamat, judul, tab baru/tutup, dan unduhan dicatat per tab; sisanya hanya dari tab yang terlihat.
      if (tab != null) { tabMsgRef.current(tab, e.data); if (tab !== actRef.current) return; }
      handle(e.data);
    };
    window.addEventListener('message', on);
    return () => window.removeEventListener('message', on);
  }, [loadImport]);

  // ---------- ekstensi (sumber URL) ----------
  // Halaman hanya punya chrome.runtime bila ada ekstensi yang mendaftarkan domain ini di externally_connectable.
  const connectExt = useCallback(() => new Promise<boolean>((res) => {
    if (port.current) { res(true); return; }
    const rt = (window as any).chrome?.runtime;
    if (!rt?.connect) { setExt('tidak'); res(false); return; }
    let p: any;
    try { p = rt.connect(EXT_ID); } catch { setExt('tidak'); res(false); return; }
    const t = setTimeout(() => { p.disconnect(); setExt('tidak'); res(false); }, 1500);
    p.onMessage.addListener((m: any) => {
      if (m?.type === 'hello') { clearTimeout(t); port.current = p; setExt('ada'); res(true); }
      else if (port.current === p) handleRef.current(m);
    });
    p.onDisconnect.addListener(() => {
      void rt.lastError;
      clearTimeout(t);
      if (port.current !== p) { setExt('tidak'); res(false); return; }
      port.current = null; setTabOpen(false); setHover('');
      setStatus((s) => (s === 'rec' ? 'pause' : s));
      if (dRef.current.src === 'url') toast('Sambungan ke ekstensi terputus. Tekan Enter di kolom alamat untuk melanjutkan.');
    });
    p.postMessage({ type: 'hello' });
  }), []);
  useEffect(() => { if (loaded && d.src === 'url' && px === 'off') connectExt(); }, [loaded, d.src, px, connectExt]);

  // ---------- proxy (sumber URL tanpa ekstensi) ----------
  const getPx = useCallback(async () => {
    const r = await fetch('/api/px', { cache: 'no-store' }).catch(() => null);
    if (r?.ok) { setPx('ok'); return (await r.json()) as { origin: string; token: string }; }
    setPx(r?.status === 401 ? 'login' : r?.status === 403 ? 'inactive' : 'off');
    return null;
  }, []);
  const openUrl = useCallback(async (url: string, fresh = false) => {
    const t = await getPx();
    if (!t) return false;
    setPxOrigin(t.origin);
    const cur = tabsRef.current.find((x) => x.id === actRef.current);
    setLoading({ host: hostOf(url), first: !cur });
    if (cur && !fresh && originOf(cur.url) === originOf(url)) {
      // Situs yang sama: buka di tab aktif, cookie dan tab lain tetap.
      setTabs((ts) => ts.map((x) => (x.id === cur.id ? { ...x, src: t.origin + toPx(url), url, k: x.k + 1 } : x)));
    } else {
      // Situs lain: sesi baru (cookie situs lama dibuang), jadi tab lain ikut ditutup.
      // shortcut: nomor tab mulai lagi dari 0; kalau ini terjadi di tengah rekaman multi-tab, skrip Playwright perlu dirapikan manual.
      const id = ++tabSeq.current.id;
      tabSeq.current.n = 1;
      setTabs([{ id, n: 0, src: `${t.origin}/__qat/start?t=${encodeURIComponent(t.token)}&u=${encodeURIComponent(url)}${fresh ? '&fresh=1' : ''}`, url, title: '', k: 0 }]);
      setAct(id);
    }
    return true;
  }, [getPx]);
  // Kembali ke recorder dengan sumber URL: buka lagi situs terakhir.
  useEffect(() => {
    if (!loaded || d.src !== 'url' || px !== 'cek') return;
    if (dRef.current.url) openUrl(dRef.current.url); else getPx();
  }, [loaded, d.src, px, openUrl, getPx]);
  useEffect(() => {
    setSlow(false);
    if (!loading) return;
    const a = setTimeout(() => setSlow(true), 8000);
    // shortcut: unduhan dari server juga memicu 'loading' tanpa halaman baru; batas 30 dtk menutupnya (proxy sendiri menyerah di 25 dtk).
    const b = setTimeout(() => setLoading(null), 30000);
    return () => { clearTimeout(a); clearTimeout(b); };
  }, [loading]);
  // Pesan berkala menjaga service worker ekstensi tetap hidup selama halaman ini terbuka.
  useEffect(() => {
    if (ext !== 'ada') return;
    const id = setInterval(() => port.current?.postMessage({ type: 'ping' }), 20000);
    return () => clearInterval(id);
  }, [ext]);

  // Timer perekaman (REC-03).
  useEffect(() => {
    if (status !== 'rec') return;
    const id = setInterval(() => patch((x) => ({ secs: x.secs + 1 })), 1000);
    return () => clearInterval(id);
  }, [status, patch]);

  // ---------- sumber & navigasi ----------
  const curAddr = () => (d.src === 'url' ? addr : d.src === 'impor' && imp.current ? 'proyek/' + imp.current.path : PRACTICE + (path === '/' ? '/login' : path));
  const setSrc = (src: Src) => {
    if (status === 'rec') { setStatus('pause'); toast('Perekaman dijeda karena sumber diganti.'); }
    patch({ src });
    setHover('');
    if (src === 'latihan') { setAddr(PRACTICE + path); pendingGo.current = path; setFrameKey((k) => k + 1); }
    if (src === 'url') { setAddr(d.url); pendingGo.current = null; if (d.url && px === 'ok') openUrl(d.url); }
    if (src === 'impor') setAddr(imp.current ? 'proyek/' + imp.current.path : '');
  };
  function openAddr(e: React.FormEvent) {
    e.preventDefault();
    const v = addr.trim();
    if (!v) return;
    patch((x) => ({ recent: [v, ...x.recent.filter((r) => r !== v)].slice(0, 5) }));
    if (v.startsWith('proyek/') && imp.current) { loadImport(v.slice(7).split('#')[0]); return; }
    const m = v.replace(/^https?:\/\//, '').match(/^([^/]*)(\/.*)?$/);
    const host = v.startsWith('/') ? PRACTICE : m?.[1] ?? '';
    if (host === PRACTICE) {
      const p = (v.startsWith('/') ? v : m?.[2]) || '/login';
      if (d.src !== 'latihan') { patch({ src: 'latihan' }); pendingGo.current = p; setFrameKey((k) => k + 1); } else post({ type: 'go', path: p });
      if (status === 'rec') addGoto(PRACTICE + p);
      return;
    }
    const url = /^https?:\/\//.test(v) ? v : 'https://' + v;
    patch({ url, src: 'url' });
    setAddr(url);
    pendingGo.current = null;
    if (px !== 'off') {
      openUrl(url).then((ok) => { if (ok && statusRef.current === 'rec') addGoto(url); });
      return;
    }
    if (status === 'rec') setStatus('pause');
    connectExt().then((ok) => {
      if (!ok) return;
      port.current.postMessage({ type: 'open', url });
      setTabOpen(true);
    });
  }
  function back() {
    if (d.src === 'impor' && imp.current?.hist.length) loadImport(imp.current.hist.pop()!, false);
    else post({ type: 'back' });
  }
  function reload() {
    if (d.src === 'url') {
      const cur = tabs.find((x) => x.id === act);
      if (!cur) { if (addr) openUrl(addr); return; }
      try { const src = pxOrigin + toPx(cur.url); setLoading({ host: hostOf(cur.url), first: false }); setTabs((ts) => ts.map((x) => (x.id === cur.id ? { ...x, src, k: x.k + 1 } : x))); } catch { /* alamat bukan http(s) */ }
      return;
    }
    if (d.src === 'latihan') pendingGo.current = path;
    setFrameKey((k) => k + 1);
  }

  // ---------- tab & unduhan (proxy) ----------
  const addPage = (type: string, value: string, meta: Record<string, any> = {}) => setSteps((s) => [...s, { id: uid(), type, locators: [], value, meta, name: '' }]);
  const focusTab = (id: number) => frames.current.get(id)?.contentWindow?.postMessage({ qat: true, type: 'focus' }, '*');
  function newTab(url: string) {
    if (!/^https?:\/\//.test(url) || !pxOrigin) return;
    const id = ++tabSeq.current.id, n = tabSeq.current.n++;
    setTabs((ts) => [...ts, { id, n, src: pxOrigin + toPx(url), url, title: '', k: 0 }]);
    setAct(id); setAddr(url); setHover('');
    setLoading({ host: hostOf(url), first: true });
    if (statusRef.current !== 'rec') return;
    setSteps((s) => {
      // Klik yang membuka tab ini ditandai, supaya baris aksinya menunggu tab baru muncul.
      const last = s[s.length - 1];
      const out = last?.type === 'click' ? [...s.slice(0, -1), { ...last, meta: { ...last.meta, newTab: n } }] : s;
      return [...out, { id: uid(), type: 'switchTab', locators: [], value: String(n), meta: { newTab: true }, name: '' }];
    });
  }
  function switchTab(id: number) {
    const t = tabs.find((x) => x.id === id);
    if (!t || id === act) return;
    setAct(id); setAddr(t.url); setHover('');
    focusTab(id);
    if (status === 'rec') addPage('switchTab', String(t.n));
  }
  function closeTab(id: number) {
    const ts = tabsRef.current, i = ts.findIndex((x) => x.id === id);
    if (i < 0 || ts.length < 2) return;
    const rest = ts.filter((x) => x.id !== id);
    setTabs(rest);
    const rec = statusRef.current === 'rec';
    if (rec) addPage('closeTab', String(ts[i].n));
    if (id !== actRef.current) return;
    const nx = rest[Math.max(0, i - 1)];
    setAct(nx.id); setAddr(nx.url); setHover('');
    focusTab(nx.id);
    if (rec) addPage('switchTab', String(nx.n));
  }
  function gotDownload(name: string) {
    setDls((x) => [{ name, at: new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) }, ...x].slice(0, 20));
    setLoading(null);
    toast(`Terunduh: ${name}`);
    if (statusRef.current !== 'rec') return;
    setSteps((s) => {
      // Klik terakhir menjadi pemicu unduhan: baris aksinya menunggu event download.
      const i = s.map((x) => x.type).lastIndexOf('click');
      const out = i >= 0 ? s.map((x, j) => (j === i ? { ...x, meta: { ...x.meta, download: name } } : x)) : s;
      return [...out, { id: uid(), type: 'download', locators: [], value: name, meta: {}, name: '' }];
    });
  }
  tabMsgRef.current = (id, m) => {
    if (m.type === 'nav') setTabs((ts) => ts.map((x) => (x.id === id ? { ...x, url: String(m.path) } : x)));
    else if (m.type === 'loaded' && m.title) setTabs((ts) => ts.map((x) => (x.id === id ? { ...x, title: String(m.title).slice(0, 80) } : x)));
    else if (m.type === 'newtab') newTab(String(m.url));
    else if (m.type === 'closetab') closeTab(id);
    else if (m.type === 'download') gotDownload(String(m.name).slice(0, 200));
  };
  opsRef.current = { switchTab, closeTab };

  // ---------- putar ulang (jalankan langkah yang sudah direkam) ----------
  // Menunggu pesan dari halaman; selesai null bila waktu habis atau putar ulang dihentikan.
  const waitMsg = (pred: (m: any, tab: number | null) => boolean, ms: number) => new Promise<any>((res) => {
    const fn = (m: any, tab: number | null) => { if (m.type === '__stop' || pred(m, tab)) { done(); res(m.type === '__stop' ? null : m); } };
    const t = setTimeout(() => { done(); res(null); }, ms);
    const done = () => { clearTimeout(t); bus.current.delete(fn); };
    bus.current.add(fn);
  });
  const waitReady = (ms = 15000) => waitMsg((m, tab) => m.type === 'ready' && (tab == null || tab === actRef.current), ms);
  async function runGoto(v: string, fresh: boolean): Promise<RunRes> {
    if (v.startsWith(PRACTICE)) {
      if (dRef.current.src !== 'latihan') patch({ src: 'latihan' });
      pendingGo.current = v.slice(PRACTICE.length) || '/login';
      setFrameKey((k) => k + 1);
    } else if (v.startsWith('proyek/')) {
      if (!imp.current) return { ok: false, msg: 'Proyek ini perlu diimpor lagi dulu (file ZIP tidak disimpan).' };
      loadImport(v.slice(7).split('#')[0], false);
    } else {
      if (dRef.current.src !== 'url') patch({ src: 'url' });
      if (!(await openUrl(v, fresh))) return { ok: false, msg: 'Situs lain hanya bisa dibuka setelah masuk dan bila proxy aktif.' };
      setAddr(v);
    }
    const ok = await waitReady();
    await sleep(400);
    return ok ? { ok: true } : { ok: false, msg: 'Halaman tidak selesai dimuat dalam 15 detik' };
  }
  async function runOne(s: Step, vars: Record<string, string>, fresh: boolean): Promise<RunRes> {
    const v = s.value ?? '';
    if (s.type === 'goto') return runGoto(v, fresh);
    if (s.type === 'setViewport') {
      const [w, h] = viewportOf(v);
      if (!w || !h) return { ok: false, msg: `Ukuran layar tidak valid: ${v}` };
      patch({ vp: v }); await sleep(400);
      return { ok: true };
    }
    if (s.type === 'switchTab' || s.type === 'closeTab') {
      const n = Number(v);
      // Tab yang sudah ditutup halamannya sendiri (window.close) berarti langkah tutup tab sudah terpenuhi.
      if (s.type === 'closeTab') { await sleep(300); const t = tabsRef.current.find((x) => x.n === n); if (t) opsRef.current.closeTab(t.id); return { ok: true }; }
      for (let i = 0; i < 50 && !runStop.current; i++) {
        const t = tabsRef.current.find((x) => x.n === n);
        if (t) {
          if (t.id !== actRef.current) opsRef.current.switchTab(t.id);
          return { ok: true };
        }
        await sleep(200);
      }
      return { ok: false, msg: s.meta?.newTab ? 'Tab baru tidak terbuka dalam 10 detik' : `Tab ${n + 1} tidak ada` };
    }
    if (s.type === 'download') {
      const got = runDls.current.length ? runDls.current.shift() : (await waitMsg((m) => m.type === 'download', 15000))?.name;
      if (got != null) runDls.current = runDls.current.filter((x) => x !== got);
      if (got == null) return { ok: false, msg: 'Tidak ada file yang terunduh dalam 15 detik' };
      return got === v ? { ok: true } : { ok: false, msg: `Yang terunduh "${got}", bukan "${v}"` };
    }
    // Langkah elemen. Halaman bisa sedang pindah: kirim ulang saat halaman baru siap.
    if (navWait.current) { await waitReady(); await sleep(250); }
    const rid = uid(), t0 = Date.now(), val = envRef(v) ? vars[envRef(v)!] ?? '' : v;
    while (Date.now() - t0 < 20000 && !runStop.current) {
      post({ type: 'run', rid, step: { type: s.type, locators: s.locators, sel: s.sel, value: val } });
      const m = await waitMsg((m, tab) => (m.type === 'ran' && m.rid === rid) || (m.type === 'ready' && (tab == null || tab === actRef.current)), 20000 - (Date.now() - t0));
      if (!m) break;
      if (m.type === 'ran') return { ok: m.ok, msg: m.msg };
      await sleep(250);
    }
    return { ok: false, msg: runStop.current ? 'Dihentikan' : 'Halaman berikutnya tidak selesai dimuat, atau bukan halaman web' };
  }
  async function runAll(vars: Record<string, string>) {
    const list = dRef.current.steps;
    if (!list.length) { toast('Belum ada langkah untuk dijalankan.'); return; }
    setRunAsk(false); setRunning(true); setRunRes({}); setHover('');
    runStop.current = false; runDls.current = []; navWait.current = false;
    // Catat unduhan dan perpindahan halaman selama putar ulang, walau terjadi sebelum langkahnya ditunggu.
    const watch = (m: any, tab: number | null) => {
      if (m.type === 'download') runDls.current.push(String(m.name));
      if (tab == null || tab === actRef.current) { if (m.type === 'loading') navWait.current = true; if (m.type === 'ready') navWait.current = false; }
    };
    bus.current.add(watch);
    bugiSay('Menjalankan ulang. Perhatikan kotaknya.');
    let fresh = true, ok = 0, skip = 0, fail: { i: number; msg?: string } | null = null;
    for (let i = 0; i < list.length && !runStop.current; i++) {
      const st = list[i];
      setRunRes((r) => ({ ...r, [st.id]: 'now' }));
      requestAnimationFrame(() => showInList(document.getElementById('st-' + st.id)));
      let r: RunRes;
      try { r = await runOne(st, vars, fresh); } catch (e: any) { r = { ok: false, msg: String(e?.message ?? e) }; }
      if (st.type === 'goto') fresh = false;
      setRunRes((x) => ({ ...x, [st.id]: r }));
      if (r.ok === false) { fail = { i, msg: r.msg }; break; }
      if (r.ok) ok++; else skip++;
      await sleep(350);
    }
    bus.current.delete(watch);
    setRunning(false);
    const total = list.length;
    if (runStop.current) toast(`Dihentikan setelah ${ok} langkah.`);
    else if (fail) { toast(`Gagal di langkah ${fail.i + 1}: ${fail.msg ?? ''}`); bugiSay('Ada yang gagal. Lihat langkah yang ditandai di panel.'); }
    else { toast(`Lancar: ${ok} dari ${total} langkah berhasil${skip ? `, ${skip} dilewati` : ''}.`); bugiSay('Semua langkah jalan. Script-nya siap dipakai.'); }
  }
  function askRun() {
    if (!d.steps.length) { toast('Rekam dulu, baru bisa dijalankan.'); return; }
    if (envVars(d.steps).length) setRunAsk(true); else runAll({});
  }
  function stopRun() {
    runStop.current = true;
    bus.current.forEach((fn) => fn({ type: '__stop' }, null));
  }
  // Dari menu Tersimpan: "Jalankan" langsung memutar ulang sesi yang dibuka.
  useEffect(() => {
    if (!loaded || localStorage.getItem('qat_run') !== '1') return;
    localStorage.removeItem('qat_run');
    const t = setTimeout(() => { if (envVars(dRef.current.steps).length) setRunAsk(true); else runAll({}); }, 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded]);

  useEffect(() => {
    if (!dlOpen) return;
    const click = (e: MouseEvent) => { if (!dlRef.current?.contains(e.target as Node)) setDlOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setDlOpen(false); };
    document.addEventListener('mousedown', click);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', click); document.removeEventListener('keydown', esc); };
  }, [dlOpen]);

  useEffect(() => {
    if (!vpOpen) return;
    const click = (e: MouseEvent) => { if (!vpRef.current?.contains(e.target as Node)) setVpOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setVpOpen(false); };
    document.addEventListener('mousedown', click);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', click); document.removeEventListener('keydown', esc); };
  }, [vpOpen]);
  useEffect(() => {
    const el = areaRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setBox({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // ---------- impor ----------
  async function importFile(f: File) {
    await withLoad(async () => {
      if (/\.json$/i.test(f.name)) {
        let j: any;
        try { j = JSON.parse(await f.text()); } catch { toast('File JSON tidak bisa dibaca.'); return; }
        if (!Array.isArray(j?.steps)) { toast('Ini bukan file sesi QAtalyst.'); return; }
        setSteps(() => j.steps.map((s: any) => ({ ...s, id: s.id ?? uid(), locators: s.locators ?? [] })));
        const v0 = j.vp ?? j.steps.find((x: any) => x?.type === 'setViewport')?.value;
        patch({ name: j.name || f.name.replace(/\.json$/i, ''), savedId: null, ...(typeof v0 === 'string' && /^(fit|\d+x\d+)$/.test(v0) ? { vp: v0 } : {}) });
        setStatus('done');
        toast(`Sesi dimuat: ${j.steps.length} langkah.`);
        return;
      }
      if (!/\.zip$/i.test(f.name)) { toast('Pilih file .json atau .zip.'); return; }
      if (f.size > MAX_ZIP) { toast('ZIP lebih dari 20 MB.'); return; }
      let files: Record<string, Uint8Array>;
      try { files = unzipSync(new Uint8Array(await f.arrayBuffer())); } catch { toast('ZIP tidak bisa dibuka.'); return; }
      const idx = Object.keys(files).filter((p) => /(^|\/)index\.html?$/i.test(p)).sort((a, b) => a.length - b.length)[0];
      if (!idx) { toast('index.html tidak ditemukan di ZIP.'); return; }
      const base = idx.includes('/') ? idx.slice(0, idx.lastIndexOf('/') + 1) : '';
      imp.current = { files, base, name: f.name, path: idx.slice(base.length), hist: [] };
      patch({ src: 'impor' });
      loadImport(idx.slice(base.length), false);
      toast('Proyek dimuat. Tekan Rekam untuk mulai.');
    }, 'Mengimpor', f.name);
  }

  // ---------- kontrol (REC-03..05) ----------
  function start() {
    if (d.src === 'url' && !pxOn) {
      if (px === 'login') { toast('Masuk dulu untuk merekam situs lain.'); return; }
      if (px !== 'off') { toast('Ketik alamat situs, lalu tekan Enter.'); return; }
      if (!port.current) { toast('Proxy belum diaktifkan dan ekstensi tidak terpasang. Pakai halaman latihan atau impor proyek.'); return; }
      if (!tabOpen) { toast('Ketik alamat situs, lalu tekan Enter.'); return; }
    }
    if (d.src === 'impor' && !imp.current) { toast('Impor proyek dulu.'); return; }
    if (status !== 'pause') { markVp(vpNow()); addGoto(curAddr()); }
    setStatus('rec');
    toast(status === 'pause' ? 'Lanjut merekam.' : 'Merekam. Klik dan isi form seperti biasa.');
    bugiSay(status === 'pause' ? 'Lanjut. Aku catat lagi.' : 'Merekam. Alt + klik untuk membuat assertion.');
  }
  function pause() { setStatus('pause'); setHover(''); bugiSay('Dijeda. Halaman tetap bisa dipakai, aksi tidak dicatat.'); }
  function stop() {
    setStatus('done'); setHover('');
    // Dihitung sedikit belakangan: isian terakhir di halaman baru dikirim setelah mode berhenti.
    setTimeout(() => {
      const n = dRef.current.steps.filter((s) => s.locators.length).length;
      toast(`Selesai. ${n} locator siap disalin.`);
      bugiSay(n ? 'Selesai. Salin satu-satu atau semua sekaligus.' : 'Belum ada langkah. Tekan Rekam lagi kalau mau lanjut.');
    }, 200);
  }
  // REC-10: Alt+Shift+R/P/S. Saat fokus di iframe, recorder meneruskannya lewat pesan 'key'.
  keyRef.current = (k) => {
    if (k === 'R' && status !== 'rec') start();
    else if (k === 'P' && status === 'rec') pause();
    else if (k === 'S' && (status === 'rec' || status === 'pause')) stop();
  };
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.altKey && e.shiftKey && !e.ctrlKey && !e.metaKey && /^Key[RPS]$/.test(e.code)) { e.preventDefault(); keyRef.current(e.code.slice(3)); }
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, []);

  // ---------- ukuran layar ----------
  const fixed = d.vp !== 'fit';
  const [vw, vh] = fixed ? viewportOf(d.vp) : [box.w, box.h];
  // Desktop/tablet butuh kotak lebar: daftar locator pindah ke bawah.
  const stack = fixed && vw >= 768;
  // Tinggi kotak mengikuti rasio layar yang dipilih (dibatasi 80% tinggi jendela).
  const areaH = fixed && box.w ? `clamp(360px, ${Math.round(((box.w - 24) * vh) / vw + 24)}px, 80vh)` : undefined;
  const scale = !fixed ? 1 : zoom || (box.w && vw && vh ? Math.max(0.1, Math.min(1, (box.w - 24) / vw, (box.h - 24) / vh)) : 1); // 24 = padding .vp-scroll
  // Situs dirender pada lebar asli lalu diperkecil, jadi media query-nya sama dengan browser biasa.
  const stage = (kids: React.ReactNode) => (fixed ? (
    <div className="vp-scroll">
      <div className="vp-stage" style={{ width: vw * scale, height: vh * scale }}>
        <div className="vp" style={{ width: vw, height: vh, transform: `scale(${scale})` }}>{kids}</div>
      </div>
    </div>
  ) : kids);
  function applyCustom(e: React.FormEvent) {
    e.preventDefault();
    const w = Math.round(Number(cust.w)), h = Math.round(Number(cust.h));
    if (!(w >= 240 && w <= 3840 && h >= 240 && h <= 2160)) { toast('Lebar 240–3840 dan tinggi 240–2160 piksel.'); return; }
    setVp(`${w}x${h}`); setVpOpen(false);
  }

  // ---------- panel ----------
  const rows = d.steps.filter((s) => s.locators.length);
  const lineOf = (s: Step) => (d.showAct && isCode(d.fmt) ? actionLine(d.fmt, s) : null) ?? stepLocator(d.fmt, s)?.text ?? '';
  async function copyOne(id: string, text: string) {
    await copyText(text);
    setCopied(id);
    setTimeout(() => setCopied((c) => (c === id ? null : c)), 1600);
    bugiSay('Tersalin. Tempel di test-mu.');
  }
  function copyAll() {
    if (!rows.length) { toast('Belum ada locator.'); return; }
    const cm = d.fmt === 'sep' ? '#' : '//';
    const src = d.showAct && isCode(d.fmt) ? d.steps : rows;
    const txt = src.map((s) => { const l = lineOf(s); return l && isCode(d.fmt) && s.name ? `${l}  ${cm} ${s.name}` : l; }).filter(Boolean).join('\n');
    copyText(txt, `${rows.length} locator tersalin.`);
  }
  function clearAll() {
    if (!d.steps.length) return;
    const prev = d;
    setSteps(() => []);
    patch({ secs: 0, savedId: null });
    setStatus('siap');
    toast('Semua langkah dihapus.', 'Urungkan', () => { setD(prev); setStatus('done'); });
  }
  function undoLast() {
    const prev = undo.current.pop();
    if (prev) patch({ steps: prev });
  }
  async function save() {
    if (!user) {
      setStatus((s) => (s === 'rec' ? 'pause' : s));
      toast('Masuk dulu untuk menyimpan. Rekamanmu tetap ada.');
      router.push('/login?next=/recorder');
      return;
    }
    if (!d.steps.length) { toast('Belum ada langkah untuk disimpan.'); return; }
    await withLoad(async () => {
      const name = d.name.trim() && d.name !== 'Sesi baru' ? d.name.trim().slice(0, 120) : `Sesi ${new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'short' })}, ${d.src === 'impor' ? imp.current?.name ?? 'proyek' : PRACTICE}`;
      const data = { steps: d.steps, fmt: d.fmt, src: d.src, showAct: d.showAct, vp: d.vp };
      const sb = supabase();
      const r = d.savedId
        ? await sb.from('sessions').update({ name, data }).eq('id', d.savedId).select('id').single()
        : await sb.from('sessions').insert({ name, data }).select('id').single();
      if (r.error) { toast(/size|check/i.test(r.error.message) ? 'Sesi terlalu besar untuk disimpan.' : `Gagal menyimpan: ${r.error.message}`); return; }
      patch({ savedId: r.data.id, name });
      logActivity('save', { session: r.data.id, steps: d.steps.length });
      toast(d.savedId ? 'Perubahan disimpan.' : 'Tersimpan. Buka lagi dari menu Tersimpan.');
    }, 'Menyimpan sesi', d.name);
  }
  const slug = () => d.name.toLowerCase().replace(/[^\w]+/g, '-').replace(/^-|-$/g, '') || 'qatalyst';
  function sessionJson() {
    setEx(false);
    if (!d.steps.length) { toast('Belum ada langkah.'); return; }
    download(`sesi-${slug()}.json`, JSON.stringify({ qatalyst: 1, name: d.name, created: new Date().toISOString(), vp: d.vp, steps: d.steps }, null, 2), 'application/json');
  }
  // LOC-07/08: elemen unik dengan nama yang bisa diubah, sebagai page object, JSON, atau CSV.
  function exportAs(kind: 'po' | 'json' | 'csv' | 'jsonFile') {
    setEx(false);
    if (!locatorList(d.fmt, d.steps).length) { toast(rows.length ? `Tidak ada locator yang bisa dinyatakan sebagai ${LOCATOR_FORMATS[d.fmt]}.` : 'Belum ada locator.'); return; }
    if (kind === 'po') copyText(pageObject(d.fmt, d.steps, d.name)!, 'Page object tersalin.');
    else if (kind === 'json') copyText(locatorsJson(d.fmt, d.steps), 'JSON tersalin.');
    else if (kind === 'csv') download(`locator-${slug()}.csv`, '\ufeff' + locatorsCsv(d.fmt, d.steps), 'text/csv');
    else download(`locator-${slug()}.json`, locatorsJson(d.fmt, d.steps), 'application/json');
  }
  useEffect(() => {
    if (!ex) return;
    const click = (e: MouseEvent) => { if (!exRef.current?.contains(e.target as Node)) setEx(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setEx(false); };
    document.addEventListener('mousedown', click);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', click); document.removeEventListener('keydown', esc); };
  }, [ex]);
  const editStep = (id: string, p: Partial<Step>) => setD((x) => ({ ...x, steps: x.steps.map((y) => (y.id === id ? { ...y, ...p } : y)) }));

  const live = status === 'rec' || status === 'pause';
  const hoverText = status === 'pause' ? 'Dijeda. Aksi tidak dicatat.' : hover || 'Arahkan kursor ke elemen. Alt + klik untuk assertion.';
  const frameDoc = d.src === 'latihan' ? practice : d.src === 'impor' && imp.current ? doc : '';
  let n = 0;

  return (
    <main className={`wrap page${stack ? ' rec-wide' : ''}`}>
      <div className="page-head">
        <h1><span className="h-ico" aria-hidden="true"><Icon name="rec" /></span>Recorder</h1>
        <div className="seg" role="tablist" aria-label="Sumber rekaman">
          {([['latihan', 'Halaman latihan'], ['url', 'URL'], ['impor', 'Impor proyek']] as const).map(([k, l]) => (
            <button key={k} role="tab" aria-selected={d.src === k} onClick={() => d.src !== k && setSrc(k)}>{l}</button>
          ))}
        </div>
      </div>
      <div className={`rgrid${stack ? ' stack' : ''}`}>
        <div>
        <section className={`browser${status === 'rec' ? ' rec' : ''}`} aria-label="Browser rekaman">
          {d.src === 'url' && tabs.length > 1 && (
            <div className="tabs" role="tablist" aria-label="Tab situs">
              {tabs.map((t) => {
                const label = t.title || hostOf(t.url);
                return (
                  <div key={t.id} className={`tab${t.id === act ? ' on' : ''}`}>
                    <button role="tab" aria-selected={t.id === act} onClick={() => switchTab(t.id)} title={t.url}>{label}</button>
                    <button className="tab-x" onClick={() => closeTab(t.id)} aria-label={`Tutup tab ${label}`} title="Tutup tab"><Icon name="x" size={13} /></button>
                  </div>
                );
              })}
            </div>
          )}
          <div className="bbar">
            <button className="nb" onClick={back} aria-label="Kembali" title="Kembali" disabled={d.src === 'url' && !pxOn}><Icon name="back" size={18} /></button>
            <button className="nb" onClick={reload} aria-label="Muat ulang" title="Muat ulang" disabled={d.src === 'url' && !pxOn}><Icon name="reload" size={18} /></button>
            <form className="addr" onSubmit={openAddr}>
              <Icon name={d.src === 'url' ? 'globe' : d.src === 'impor' ? 'file' : 'lock'} size={15} />
              <input value={addr} onChange={(e) => setAddr(e.target.value)} list="recent" spellCheck={false} autoComplete="off" aria-label="Alamat halaman, tekan Enter untuk membuka" placeholder="Ketik alamat lalu Enter" />
              <datalist id="recent">{d.recent.map((r) => <option key={r} value={r} />)}</datalist>
              <button className="sr-only" tabIndex={-1}>Buka</button>
            </form>
            {d.src === 'url' && dls.length > 0 && (
              <div className="um" ref={dlRef}>
                <button className="nb dl-btn" onClick={() => setDlOpen(!dlOpen)} aria-expanded={dlOpen} aria-label={`Unduhan, ${dls.length} file`} title="Unduhan"><Icon name="down" size={18} /><span className="dl-n" aria-hidden="true">{dls.length}</span></button>
                {dlOpen && (
                  <div className="um-menu dl-menu" role="dialog" aria-label="Unduhan">
                    <p className="dl-h">Unduhan</p>
                    <ul>{dls.map((x, i) => <li key={i}><Icon name="file" size={15} /><span>{x.name}</span><time>{x.at}</time></li>)}</ul>
                    <p className="note">Tersimpan di folder unduhan browsermu. Saat merekam, tiap unduhan jadi langkah &ldquo;File terunduh&rdquo; untuk dicek di skrip uji.</p>
                  </div>
                )}
              </div>
            )}
            <div className="um" ref={vpRef}>
              <button className="nb vp-btn" onClick={() => { setVpOpen(!vpOpen); setCust({ w: String(vw), h: String(vh) }); }} aria-expanded={vpOpen} aria-label={`Ukuran layar ${vpText(vpNow())}, zoom ${Math.round(scale * 100)}%`} title="Ukuran layar">
                <Icon name="screen" size={18} /><span className="vp-lbl" aria-hidden="true">{vpText(vpNow())}<small>{Math.round(scale * 100)}%</small></span>
              </button>
              {vpOpen && (
                <div className="um-menu vp-menu" role="dialog" aria-label="Ukuran layar">
                  <p className="dl-h">Ukuran layar</p>
                  <div className="vp-list">
                    {VPS.map(([v, n]) => (
                      <button key={v} aria-pressed={d.vp === v} onClick={() => { setVp(v); setVpOpen(false); }}><span>{n}</span><span className="vp-px">{vpText(v)}</span></button>
                    ))}
                    <button aria-pressed={!fixed} onClick={() => { setVp('fit'); setVpOpen(false); }}><span>Sesuai kotak</span><span className="vp-px">{vpText(`${box.w}x${box.h}`)}</span></button>
                  </div>
                  <form className="vp-cust" onSubmit={applyCustom}>
                    <label>Lebar<input type="number" inputMode="numeric" min={240} max={3840} value={cust.w} onChange={(e) => setCust((c) => ({ ...c, w: e.target.value }))} /></label>
                    <span aria-hidden="true">×</span>
                    <label>Tinggi<input type="number" inputMode="numeric" min={240} max={2160} value={cust.h} onChange={(e) => setCust((c) => ({ ...c, h: e.target.value }))} /></label>
                    <button className="btn soft sm" type="submit">Pakai</button>
                  </form>
                  {fixed && (
                    <div className="seg vp-zoom" role="group" aria-label="Zoom tampilan">
                      {ZOOMS.map(([z, n]) => <button key={n} aria-pressed={zoom === z} onClick={() => setZoom(z)}>{n}</button>)}
                    </div>
                  )}
                  <p className="note">Situs melihat lebar ini, jadi menu dan sidebar tampil sama seperti di browser dengan ukuran itu. Zoom hanya memperkecil tampilan di sini. Saat merekam, ganti ukuran jadi langkah di skrip.</p>
                </div>
              )}
            </div>
            {stack && rows.length > 0 && (
              <button className="lc-jump" onClick={() => document.getElementById('locator')?.scrollIntoView({ behavior: 'smooth', block: 'start' })} title="Lihat daftar locator di bawah">{rows.length} locator</button>
            )}
            <div className="recbox" role="group" aria-label="Kontrol rekaman">
              {live ? <>
                <span className={`rtime ${status}`}><i aria-hidden="true" /><span className="sr-only">{STATUS[status]}, </span>{mmss(d.secs)}</span>
                {status === 'rec'
                  ? <button className="nb" onClick={pause} aria-label="Jeda" title="Jeda (Alt+Shift+P)" aria-keyshortcuts="Alt+Shift+P"><Icon name="pause" size={16} /></button>
                  : <button className="nb" onClick={start} aria-label="Lanjut merekam" title="Lanjut (Alt+Shift+R)" aria-keyshortcuts="Alt+Shift+R"><Icon name="play" size={16} /></button>}
                <button className="nb" onClick={stop} aria-label="Selesai merekam" title="Selesai (Alt+Shift+S)" aria-keyshortcuts="Alt+Shift+S"><Icon name="stop" size={15} /></button>
              </> : running ? <>
                <span className="rtime run" aria-live="polite">Menjalankan {Object.keys(runRes).length}/{d.steps.length}</span>
                <button className="nb" onClick={stopRun} aria-label="Hentikan putar ulang" title="Hentikan"><Icon name="stop" size={15} /></button>
              </> : <>
                {d.steps.length > 0 && <button className="btn soft sm run-btn" onClick={askRun} title="Jalankan ulang langkah yang sudah direkam" aria-label="Jalankan"><Icon name="play" size={14} /><span className="lbl">Jalankan</span></button>}
                <button className="btn go sm rec-btn" onClick={start} title="Mulai merekam (Alt+Shift+R)" aria-keyshortcuts="Alt+Shift+R"><Icon name="rec" size={14} />Rekam</button>
              </>}
            </div>
          </div>
          <div className="view-area" ref={areaRef} style={{ height: areaH }}>
            {d.src === 'url' && pxOn ? (
              // Domain proxy berbeda dari domain QAtalyst, jadi allow-same-origin aman: situs tetap tidak bisa membaca sesi QAtalyst.
              stage(tabs.map((t) => (
                <iframe key={`${t.id}-${t.k}`} hidden={t.id !== act} title={t.id === act ? 'Situs yang direkam' : `Tab ${t.title || hostOf(t.url)}`} src={t.src}
                  ref={(el) => { if (el) frames.current.set(t.id, el); else frames.current.delete(t.id); if (t.id === act) frame.current = el; }}
                  sandbox="allow-scripts allow-forms allow-same-origin allow-popups allow-modals allow-downloads" onLoad={() => { if (t.id === actRef.current) setLoading(null); }} />
              )))
            ) : d.src === 'url' ? (
              <div className="center"><div className="box">
                <div className="bugi-s"><Bugi /></div>
                {px === 'login' ? <>
                  <h2>Masuk untuk merekam situs lain</h2>
                  <p className="note">Situs dibuka lewat server QAtalyst, jadi fitur ini khusus akun terdaftar. Halaman latihan tetap bisa dipakai tanpa akun.</p>
                  <div className="row" style={{ justifyContent: 'center' }}>
                    <Link className="btn dark sm" href="/login?next=/recorder">Masuk</Link>
                    <button className="btn soft sm" onClick={() => setSrc('latihan')}>Pakai halaman latihan</button>
                  </div>
                </> : px === 'inactive' ? <>
                  <h2>Akunmu sedang nonaktif</h2>
                  <p className="note">Hubungi admin untuk mengaktifkannya lagi.</p>
                </> : px === 'off' && ext === 'ada' && tabOpen ? <>
                  <h2>Situs terbuka di tab baru</h2>
                  <p className="note">Tekan Rekam, lalu pakai situs di tab itu. Langkahnya muncul di panel kanan.</p>
                </> : px === 'off' && ext !== 'ada' && d.url ? <>
                  <h2>Rekam situs lain belum aktif</h2>
                  <p className="note">Admin perlu mengaktifkan proxy recorder (lihat README). Sementara itu, pakai halaman latihan atau impor proyek.</p>
                  <button className="btn soft sm" onClick={() => setSrc('latihan')}>Pakai halaman latihan</button>
                </> : <>
                  <h2>Ketik alamat situs</h2>
                  <p className="note">Misalnya staging.tokoanda.com/login, lalu tekan Enter. Situsnya terbuka di kotak ini dan bisa langsung direkam, termasuk login.</p>
                </>}
              </div></div>
            ) : d.src === 'impor' && !imp.current ? (
              <div className="center">
                <div className={`drop${over ? ' over' : ''}`} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); const f = e.dataTransfer.files[0]; if (f) importFile(f); }}>
                  <Icon name="up" size={28} />
                  <h2>Impor proyek</h2>
                  <p className="note">Sesi QAtalyst (.json) atau build web statis (.zip berisi index.html, maks. 20 MB). File dibaca di browser, tidak diunggah.</p>
                  <button className="btn dark sm" onClick={() => fileIn.current?.click()}>Pilih file</button>
                </div>
              </div>
            ) : frameDoc ? (
              // NFR-04: halaman berjalan di origin terpisah (sandbox tanpa allow-same-origin), hanya bicara lewat postMessage.
              stage(<iframe key={`${d.src}-${frameKey}`} ref={frame} title="Halaman yang direkam" sandbox="allow-scripts allow-forms" srcDoc={frameDoc} />)
            ) : <div className="center"><p className="note">Memuat halaman latihan…</p></div>}
            {runAsk && (
              <div className="center run-ask"><form className="box card" onSubmit={(e) => { e.preventDefault(); runAll(env); }}>
                <h2>Isi nilai rahasia</h2>
                <p className="note">Nilai aslinya tidak pernah direkam. Isi untuk putar ulang ini saja; tidak disimpan.</p>
                {envVars(d.steps).map((k: string) => (
                  <label key={k} className="f">{k}<input type="password" autoComplete="off" value={env[k] ?? ''} onChange={(e) => setEnv((x) => ({ ...x, [k]: e.target.value }))} /></label>
                ))}
                <div className="row" style={{ justifyContent: 'center' }}>
                  <button className="btn dark sm" type="submit"><Icon name="play" size={14} />Jalankan</button>
                  <button className="btn soft sm" type="button" onClick={() => setRunAsk(false)}>Batal</button>
                </div>
              </form></div>
            )}
            {loading && d.src === 'url' && pxOn ? <>
              <div className="pbar" role="progressbar" aria-label={`Memuat ${loading.host}`}><i /></div>
              {loading.first && <div className="center pload"><div className="ld-box">
                {/* Loader yang sama dengan pindah halaman di aplikasi, tapi hanya di dalam kotak agar panel tetap bisa dipakai. */}
                <div className="ld-ring">
                  <svg className="spin" viewBox="0 0 108 108" aria-hidden="true"><circle cx="54" cy="54" r="47" fill="none" stroke="var(--color-rule)" strokeWidth="7" /><circle cx="54" cy="54" r="47" fill="none" stroke="var(--color-accent)" strokeWidth="7" strokeLinecap="round" strokeDasharray="80 220" /></svg>
                  <Logo size={52} />
                </div>
                <span className="ld-text">Memuat {loading.host}…</span>
                <span className="note">{slow ? 'Situsnya lambat menjawab. Ditunggu sampai 25 detik.' : 'Halaman diambil lewat server QAtalyst, lalu recorder dipasang.'}</span>
              </div></div>}
              <div className="sbar" role="status">{slow ? `Masih menunggu ${loading.host}…` : `Memuat ${loading.host}…`}</div>
            </> : running ? <div className="sbar" aria-hidden="true">Putar ulang, langkah {Object.keys(runRes).length} dari {d.steps.length}</div> : live && <div className="sbar" aria-hidden="true">{hoverText}</div>}
          </div>
        </section>
        <Buddy first="Pilih sumber, tekan Rekam, lalu klik di halaman." />
        </div>

        <section className="panel" id="locator" aria-label="Locator">
          <div className="ph">
            <div className="ph-top">
              <h2>Locator{rows.length > 0 && <span className="cnt">{rows.length}</span>}</h2>
              <select value={d.fmt} onChange={(e) => patch({ fmt: e.target.value })} aria-label="Format locator">
                {Object.entries(LOCATOR_FORMATS).map(([k, v]) => <option key={k} value={k}>{v as string}</option>)}
              </select>
            </div>
            <label className="f">Nama sesi<input className="name" value={d.name} onChange={(e) => patch({ name: e.target.value })} maxLength={120} /></label>
            <div className="ph-tools">
              <label className="chk"><input type="checkbox" checked={d.showAct} onChange={(e) => patch({ showAct: e.target.checked })} disabled={!isCode(d.fmt)} /> Tampilkan baris aksi</label>
              <button className="ibtn" onClick={undoLast} disabled={!undo.current.length} aria-label="Urungkan" title="Urungkan"><Icon name="undo" /></button>
              <button className="ibtn" onClick={clearAll} disabled={!d.steps.length} aria-label="Hapus semua langkah" title="Hapus semua"><Icon name="trash" /></button>
            </div>
          </div>
          <div className="pb">
            {d.steps.length ? (
              <ol className="lst">
                {d.steps.map((s) => {
                  const rr = runRes[s.id], rc = rr === 'now' ? ' run-now' : rr ? (rr.ok ? ' run-ok' : rr.ok === null ? ' run-skip' : ' run-fail') : '';
                  const rmsg = rr && rr !== 'now' && rr.msg ? <p className="run-msg" role={rr.ok === false ? 'alert' : undefined}>{rr.msg}</p> : null;
                  if (!s.locators.length) {
                    const al = s.type !== 'goto' && d.showAct && isCode(d.fmt) ? actionLine(d.fmt, s) : null;
                    return (
                      <li key={s.id} id={'st-' + s.id} className={'go-row' + rc}>
                        <Icon name={s.type === 'download' ? 'down' : s.type === 'goto' ? 'globe' : s.type === 'setViewport' ? 'screen' : 'file'} size={15} /><span>{pageText(s)}</span>
                        {s.type !== 'goto' && <button className="ibtn go-x" onClick={() => setSteps((x) => x.filter((y) => y.id !== s.id))} aria-label={`Hapus langkah ${pageText(s)}`}><Icon name="x" size={14} /></button>}
                        {al && <code className="act">{al}</code>}
                        {rmsg}
                      </li>
                    );
                  }
                  n += 1;
                  const sl = stepLocator(d.fmt, s);
                  const opts = s.locators.map((l, j) => ({ j, t: formatLocator(d.fmt, l) })).filter((o) => o.t != null);
                  const act = d.showAct && isCode(d.fmt) ? actionLine(d.fmt, s) : null;
                  const score = sl?.locator.score ?? 0;
                  const text = act ?? sl?.text ?? '';
                  return (
                    <li key={s.id} id={'st-' + s.id} className={'it' + rc}>
                      <span className="it-n">{rr && rr !== 'now' && rr.ok ? <Icon name="check" size={14} /> : rr && rr !== 'now' && rr.ok === false ? <Icon name="x" size={14} /> : n}<span className="sr-only">{rr === 'now' ? ', sedang dijalankan' : rr ? (rr.ok ? ', berhasil' : rr.ok === null ? ', dilewati' : ', gagal') : ''}</span></span>
                      <div>
                        <div className="it-h">{ACT[s.type] ?? s.type} <input className="el" value={s.name} onChange={(e) => editStep(s.id, { name: e.target.value })} maxLength={60} placeholder="Beri nama" title="Ubah nama elemen" aria-label={`Nama elemen langkah ${n}`} />
                          {(s.type === 'fill' || s.type === 'select') && <span className="val" title={s.meta?.masked ? 'Nilai asli tidak dicatat. Isi lewat variabel lingkungan saat tes dijalankan.' : s.value ?? ''}>“{s.value}”</span>}
                          {s.meta?.masked && <span className="tag" title="Nilai asli tidak pernah dikirim keluar halaman">rahasia</span>}
                          {sl?.locator.dup && <span className="tag warn">tidak unik</span>}
                        </div>
                        <code>{sl?.text ?? 'Tidak tersedia di format ini'}</code>
                        {act && <code className="act">{act}</code>}
                        {rmsg}
                        <div className="it-tools">
                          {opts.length > 1 && (
                            <select value={s.locators.indexOf(sl!.locator)} onChange={(e) => editStep(s.id, { sel: +e.target.value })} aria-label={`Locator lain untuk langkah ${n}`}>
                              {opts.map((o) => <option key={o.j} value={o.j}>{o.t}</option>)}
                            </select>
                          )}
                          <span className={`meter${score < 50 ? ' weak' : ''}`} title="Skor stabilitas"><i><b style={{ width: `${score}%` }} /></i>{score}</span>
                        </div>
                      </div>
                      <div className="it-side">
                        <button className={`copy${copied === s.id ? ' done' : ''}`} onClick={() => copyOne(s.id, text)} disabled={!text} aria-label={`Salin locator ${n}`}><Icon name={copied === s.id ? 'check' : 'copy'} size={15} />{copied === s.id ? 'Tersalin' : 'Salin'}</button>
                        <button className="ibtn" onClick={() => setSteps((x) => x.filter((y) => y.id !== s.id))} aria-label={`Hapus langkah ${n}`}><Icon name="x" size={16} /></button>
                      </div>
                    </li>
                  );
                })}
              </ol>
            ) : (
              <div className="empty"><Figure name="loupe" className="empty-fig" label="Kaca pembesar di atas lembar kosong: belum ada locator" /><p>Belum ada locator. Tekan Rekam, lalu klik di halaman.</p></div>
            )}
            <div ref={listEnd} />
          </div>
          <div className="pf">
            <button className="btn dark sm" onClick={copyAll}><Icon name="copy" />Salin semua</button>
            {user
              ? <button className="btn soft sm" onClick={save}><Icon name="save" />Simpan</button>
              : <button className="btn locked sm" onClick={save} title="Masuk dulu untuk menyimpan"><Icon name="lock" />Simpan</button>}
            <div className="um" ref={exRef}>
              <button className="btn ghost sm" onClick={() => setEx(!ex)} aria-expanded={ex} aria-haspopup="menu"><Icon name="down" />Ekspor</button>
              {ex && (
                <div className="um-menu up" role="menu">
                  <button role="menuitem" onClick={() => exportAs('po')}><Icon name="copy" />Salin page object</button>
                  <button role="menuitem" onClick={() => exportAs('json')}><Icon name="copy" />Salin JSON</button>
                  <button role="menuitem" onClick={() => exportAs('csv')}><Icon name="down" />Unduh CSV</button>
                  <button role="menuitem" onClick={() => exportAs('jsonFile')}><Icon name="down" />Unduh JSON</button>
                  <button role="menuitem" onClick={sessionJson}><Icon name="down" />Unduh sesi (.json)</button>
                </div>
              )}
            </div>
          </div>
        </section>
      </div>
      <input ref={fileIn} type="file" accept=".json,.zip" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) importFile(f); e.target.value = ''; }} />
    </main>
  );
}
