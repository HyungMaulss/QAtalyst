'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { supabase } from '@/lib/supabase/client';
import { Logo } from './icons';

// ---------- Loading overlay (LDG-01..04) ----------
const MIN = 300, SLOW = 15;
let busyN = 0;
const emit = (label?: string, detail?: string) => window.dispatchEvent(new CustomEvent('qat-busy', { detail: { n: busyN, label, detail } }));
// label = apa yang sedang dikerjakan ("Menyimpan"), detail = objeknya ("Sesi Login BAC").
export function busy(on: boolean, label?: string, detail?: string) { busyN = Math.max(0, busyN + (on ? 1 : -1)); emit(label, detail); }

// Menjalankan fn dengan overlay; overlay tampil minimal 300 ms agar tidak berkedip.
export async function withLoad<T>(fn: () => Promise<T> | T, label = 'Memuat', detail?: string): Promise<T> {
  busy(true, label, detail);
  const t0 = Date.now();
  try { return await fn(); } finally {
    const w = MIN - (Date.now() - t0);
    if (w > 0) await new Promise((r) => setTimeout(r, w));
    busy(false);
  }
}

// Pindah halaman lewat router.push: overlay bertahan sampai halaman tujuan tampil.
export function navBusy(label: string, detail?: string) { window.dispatchEvent(new CustomEvent('qat-nav', { detail: { label, detail } })); }

// Untuk form server action (useActionState): overlay selama pending.
export function usePendingLoad(pending: boolean, label: string, detail?: string) {
  useEffect(() => {
    if (!pending) return;
    busy(true, label, detail);
    return () => busy(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pending]);
}

// Pengganti teks "Memuat…" di dalam halaman (daftar, tabel).
export function Pending({ text, pad }: { text: string; pad?: boolean }) {
  return <p className="pending" role="status" style={pad ? { padding: 16 } : undefined}><svg className="spin" viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="8" fill="none" stroke="var(--color-rule)" strokeWidth="3" /><circle cx="10" cy="10" r="8" fill="none" stroke="var(--color-accent)" strokeWidth="3" strokeLinecap="round" strokeDasharray="14 40" /></svg>{text}</p>;
}

// ---------- Toast ----------
export const toast = (msg: string, act?: string, fn?: () => void) => window.dispatchEvent(new CustomEvent('qat-toast', { detail: { msg, act, fn } }));

export async function copyText(t: string, msg = 'Tersalin.') {
  try { await navigator.clipboard.writeText(t); toast(msg); } catch {
    toast('Gagal menyalin. Pilih teks lalu salin manual.');
  }
}

export function Feedback() {
  const [n, setN] = useState(0);
  const [info, setInfo] = useState<{ label: string; detail?: string }>({ label: 'Memuat' });
  const [secs, setSecs] = useState(0);
  const [hidden, setHidden] = useState(false);
  const [t, setT] = useState<{ msg: string; act?: string; fn?: () => void } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const path = usePathname();
  const nav = useRef(0);

  useEffect(() => {
    const on = (e: Event) => { const d = (e as CustomEvent).detail; setN(d.n); if (d.label) setInfo({ label: d.label, detail: d.detail }); };
    const onNav = (e: Event) => {
      const d = (e as CustomEvent).detail, t0 = Date.now();
      nav.current = t0; busy(true, d.label, d.detail);
      setTimeout(() => { if (nav.current === t0) { nav.current = 0; busy(false); } }, 12_000);
    };
    let tt: ReturnType<typeof setTimeout>;
    const onT = (e: Event) => { const d = (e as CustomEvent).detail; setT(d); clearTimeout(tt); tt = setTimeout(() => setT(null), d.act ? 6000 : 3000); };
    // Pindah halaman lewat link internal: tampilkan overlay sampai pathname berubah.
    const click = (e: MouseEvent) => {
      const a = (e.target as Element).closest?.('a[href]') as HTMLAnchorElement | null;
      if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || a.target || a.hasAttribute('download')) return;
      const u = new URL(a.href, location.href);
      if (u.origin !== location.origin || u.pathname === location.pathname) return;
      nav.current = Date.now();
      // Pengaman: kalau halaman ternyata tidak berpindah (klik dibatalkan skrip lain), overlay ditutup sendiri.
      const t0 = nav.current;
      setTimeout(() => { if (nav.current === t0) { nav.current = 0; busy(false); } }, 12_000);
      const name = (a.getAttribute('aria-label') || a.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 40);
      busy(true, name ? `Membuka ${name}` : 'Membuka halaman');
    };
    window.addEventListener('qat-busy', on);
    window.addEventListener('qat-nav', onNav);
    window.addEventListener('qat-toast', onT);
    // Fase capture: Link Next.js memanggil preventDefault sebelum listener biasa di document berjalan.
    document.addEventListener('click', click, true);
    return () => { window.removeEventListener('qat-busy', on); window.removeEventListener('qat-nav', onNav); window.removeEventListener('qat-toast', onT); document.removeEventListener('click', click, true); clearTimeout(tt); };
  }, []);

  useEffect(() => {
    if (!nav.current) return;
    const w = Math.max(0, MIN - (Date.now() - nav.current));
    nav.current = 0;
    const id = setTimeout(() => busy(false), w);
    return () => clearTimeout(id);
  }, [path]);

  useEffect(() => {
    setSecs(0);
    setHidden(false);
    if (!n) return;
    box.current?.focus({ preventScroll: true });
    const id = setInterval(() => setSecs((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, [n]);
  useEffect(() => {
    const app = document.getElementById('app');
    if (app) app.inert = n > 0 && !hidden;
  }, [n, hidden]);
  const on = n > 0 && !hidden;
  const hint = secs < 3 ? '' : secs < 8 ? `${secs} detik` : secs < SLOW ? `${secs} detik · server agak lambat, tunggu sebentar` : `${secs} detik`;

  return (
    <>
      <div ref={box} className={`loader${on ? ' on' : ''}`} role="status" aria-live="polite" aria-hidden={!on} tabIndex={-1}>
        <div className="ld-box">
          <div className="ld-ring">
            <svg className="spin" viewBox="0 0 108 108" aria-hidden="true"><circle cx="54" cy="54" r="47" fill="none" stroke="var(--color-rule)" strokeWidth="7" /><circle cx="54" cy="54" r="47" fill="none" stroke="var(--color-accent)" strokeWidth="7" strokeLinecap="round" strokeDasharray="80 220" /></svg>
            <Logo size={52} />
          </div>
          <span className="ld-text">{/…$/.test(info.label) ? info.label : info.label + '…'}</span>
          {info.detail && <span className="ld-detail">{info.detail}</span>}
          <span className="ld-bar" aria-hidden="true"><i /></span>
          <span className="ld-hint" aria-hidden="true">{hint || '\u00a0'}</span>
          {secs >= SLOW && (
            <div className="ld-slow">
              <span className="note">Belum ada jawaban dari server. Koneksi mungkin terputus.</span>
              <div className="row" style={{ justifyContent: 'center' }}>
                <button className="btn dark sm" onClick={() => location.reload()}>Muat ulang</button>
                <button className="btn soft sm" onClick={() => setHidden(true)}>Tetap tunggu</button>
              </div>
            </div>
          )}
        </div>
      </div>
      <div className={`toast${t ? ' on' : ''}`} role="status" aria-live="polite">
        <span>{t?.msg}</span>
        {t?.act && <button onClick={() => { t.fn?.(); setT(null); }}>{t.act}</button>}
      </div>
    </>
  );
}

// ---------- Data & utilitas ----------
// Memuat data sisi klien; RLS Supabase yang menentukan apa yang boleh dibaca.
export function useLoad<T = any>(fn: () => PromiseLike<any>, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const reload = useCallback(async () => {
    setLoading(true);
    try {
      const r = await fn();
      setData(r.data); setError(r.error?.message ?? null);
    } catch (e: any) {
      setError(e?.message ?? 'Koneksi gagal');
    }
    setLoading(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  useEffect(() => { reload(); }, [reload]);
  return { data, error, loading, reload, setData };
}

export const logActivity = (action: string, detail: Record<string, unknown> = {}) => supabase().from('activity_logs').insert({ action, detail });

export function download(name: string, content: string | Uint8Array, type = 'text/plain') {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([content as BlobPart], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export const fmtDate = (d: string | number) => new Date(d).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' });

export function ErrorNote({ error, retry }: { error: string | null; retry?: () => void }) {
  return error ? <div className="notice bad" role="alert">Gagal memuat data: {error}{retry && <button className="btn ghost sm" style={{ marginLeft: 'auto' }} onClick={retry}>Coba lagi</button>}</div> : null;
}
