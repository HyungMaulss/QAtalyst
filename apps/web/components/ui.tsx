'use client';
import { useCallback, useEffect, useState } from 'react';
import { zipSync, strToU8 } from 'fflate';
import { supabase } from '@/lib/supabase/client';

const LABEL: Record<string, string> = {
  passed: 'Lulus', failed: 'Gagal', flaky: 'Flaky', running: 'Berjalan', skipped: 'Dilewati', cancelled: 'Dibatalkan',
  queued: 'Antre', stopping: 'Menghentikan', done: 'Selesai',
};
export const Status = ({ s }: { s: string }) => <span className={`status s-${s}`}>{LABEL[s] ?? s}</span>;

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

export function downloadZip(name: string, files: Record<string, string>) {
  const tree = Object.fromEntries(Object.entries(files).map(([p, c]) => [`${name}/${p}`, strToU8(c)]));
  download(`${name}.zip`, zipSync(tree), 'application/zip');
}

export const fmtDate = (d: string) => new Date(d).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' });
export const fmtMs = (ms?: number | null) => (ms == null ? '–' : ms < 1000 ? `${ms} ms` : ms < 60_000 ? `${(ms / 1000).toFixed(1)} dtk` : `${Math.floor(ms / 60_000)} mnt ${Math.round((ms % 60_000) / 1000)} dtk`);

export function Loading({ what }: { what: string }) {
  return <p className="muted" role="status">Memuat {what}…</p>;
}
export function ErrorNote({ error }: { error: string | null }) {
  return error ? <div className="notice bad err" role="alert">Gagal memuat data: {error}</div> : null;
}
