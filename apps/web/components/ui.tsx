'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { supabase } from '@/lib/supabase/client';
import { Logo } from './icons';

// ---------- Loading overlay (LDG-01..04) ----------
const MIN = 300, SLOW = 15_000;
let busyN = 0;
const emit = (label?: string) => window.dispatchEvent(new CustomEvent('qat-busy', { detail: { n: busyN, label } }));
export function busy(on: boolean, label?: string) { busyN = Math.max(0, busyN + (on ? 1 : -1)); emit(label); }

// Menjalankan fn dengan overlay; overlay tampil minimal 300 ms agar tidak berkedip.
export async function withLoad<T>(fn: () => Promise<T> | T, label = 'Memuat'): Promise<T> {
  busy(true, label);
  const t0 = Date.now();
  try { return await fn(); } finally {
    const w = MIN - (Date.now() - t0);
    if (w > 0) await new Promise((r) => setTimeout(r, w));
    busy(false);
  }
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
  const [label, setLabel] = useState('Memuat');
  const [slow, setSlow] = useState(false);
  const [t, setT] = useState<{ msg: string; act?: string; fn?: () => void } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const path = usePathname();
  const nav = useRef(0);

  useEffect(() => {
    const on = (e: Event) => { const d = (e as CustomEvent).detail; setN(d.n); if (d.label) setLabel(d.label); };
    let tt: ReturnType<typeof setTimeout>;
    const onT = (e: Event) => { const d = (e as CustomEvent).detail; setT(d); clearTimeout(tt); tt = setTimeout(() => setT(null), d.act ? 6000 : 3000); };
    // Pindah halaman lewat link internal: tampilkan overlay sampai pathname berubah.
    const click = (e: MouseEvent) => {
      const a = (e.target as Element).closest?.('a[href]') as HTMLAnchorElement | null;
      if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || a.target || a.hasAttribute('download')) return;
      const u = new URL(a.href, location.href);
      if (u.origin !== location.origin || u.pathname === location.pathname) return;
      nav.current = Date.now();
      busy(true, 'Memuat halaman');
    };
    window.addEventListener('qat-busy', on);
    window.addEventListener('qat-toast', onT);
    document.addEventListener('click', click);
    return () => { window.removeEventListener('qat-busy', on); window.removeEventListener('qat-toast', onT); document.removeEventListener('click', click); clearTimeout(tt); };
  }, []);

  useEffect(() => {
    if (!nav.current) return;
    const w = Math.max(0, MIN - (Date.now() - nav.current));
    nav.current = 0;
    const id = setTimeout(() => busy(false), w);
    return () => clearTimeout(id);
  }, [path]);

  useEffect(() => {
    const app = document.getElementById('app');
    if (app) app.inert = n > 0;
    setSlow(false);
    if (!n) return;
    box.current?.focus({ preventScroll: true });
    const id = setTimeout(() => setSlow(true), SLOW);
    return () => clearTimeout(id);
  }, [n]);

  return (
    <>
      <div ref={box} className={`loader${n ? ' on' : ''}`} role="status" aria-live="polite" aria-hidden={!n} tabIndex={-1}>
        <div className="ld-box">
          <div className="ld-ring">
            <svg className="spin" viewBox="0 0 108 108" aria-hidden="true"><circle cx="54" cy="54" r="47" fill="none" stroke="var(--leaf)" strokeWidth="7" /><circle cx="54" cy="54" r="47" fill="none" stroke="var(--orange)" strokeWidth="7" strokeLinecap="round" strokeDasharray="80 220" /></svg>
            <Logo size={52} />
          </div>
          <span className="ld-text">{slow ? 'Belum selesai juga.' : label}</span>
          {slow && <div className="stack" style={{ justifyItems: 'center' }}><span className="note">Koneksi mungkin terputus.</span><button className="btn dark sm" onClick={() => location.reload()}>Coba lagi</button></div>}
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
