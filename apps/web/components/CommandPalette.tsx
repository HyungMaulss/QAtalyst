'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase/client';
import { Icon } from './icons';

type Item = { label: string; hint: string; href: string; icon: string };

// Ctrl/Cmd+K: lompat ke menu, aksi cepat, rekaman, atau load test project aktif.
export const openPalette = () => window.dispatchEvent(new Event('qa-palette'));

export function CommandPalette({ dialogRef, menus, can, projectId }: { dialogRef: React.RefObject<HTMLDialogElement | null>; menus: any[]; can: (m: string, a: any) => boolean; projectId?: string }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [q, setQ] = useState('');
  const [active, setActive] = useState(0);
  const [records, setRecords] = useState<Item[]>([]);

  useEffect(() => {
    const show = () => { if (!dialogRef.current?.open) { dialogRef.current?.showModal(); onOpen(); } };
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); show(); }
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('qa-palette', show);
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('qa-palette', show); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dialogRef, projectId]);

  async function onOpen() {
    setQ(''); setActive(0);
    setTimeout(() => input.current?.focus(), 0);
    if (!projectId) return;
    const sb = supabase();
    const [r, l] = await Promise.all([
      can('recorder', 'view') ? sb.from('recordings').select('id, name').eq('project_id', projectId).order('created_at', { ascending: false }).limit(50) : { data: [] },
      can('loadtest', 'view') ? sb.from('load_tests').select('id, name').eq('project_id', projectId).order('created_at', { ascending: false }).limit(50) : { data: [] },
    ]);
    setRecords([
      ...(r.data ?? []).map((x: any) => ({ label: x.name, hint: 'Rekaman', href: `/recorder/${x.id}`, icon: 'record' })),
      ...(l.data ?? []).map((x: any) => ({ label: x.name, hint: 'Load test', href: `/load/${x.id}`, icon: 'gauge' })),
    ]);
  }

  const items = useMemo(() => {
    const base: Item[] = [
      ...(can('recorder', 'create') ? [{ label: 'Rekam skenario web baru', hint: 'Aksi', href: '/recorder?new=1', icon: 'plus' }] : []),
      ...(can('loadtest', 'create') ? [{ label: 'Buat load test baru', hint: 'Aksi', href: '/load?new=1', icon: 'plus' }] : []),
      ...(can('history', 'create') ? [{ label: 'Import hasil CI', hint: 'Aksi', href: '/history?import=1', icon: 'plus' }] : []),
      ...menus.map((m) => ({ label: m.name, hint: 'Menu', href: m.route, icon: m.icon })),
      ...records,
    ];
    const t = q.trim().toLowerCase();
    return (t ? base.filter((i) => i.label.toLowerCase().includes(t)) : base).slice(0, 12);
  }, [q, menus, records, can]);

  function go(i: Item) {
    dialogRef.current?.close();
    if (i.href.endsWith('.html')) window.open(i.href, '_blank'); else router.push(i.href);
  }

  return (
    <dialog ref={dialogRef} className="modal palette" aria-label="Cari cepat" onClick={(e) => e.target === e.currentTarget && dialogRef.current?.close()}>
      <div className="palette-input"><Icon name="search" />
        <input ref={input} value={q} onChange={(e) => { setQ(e.target.value); setActive(0); }} placeholder="Cari menu, rekaman, load test, atau aksi…" aria-label="Cari"
          role="combobox" aria-expanded="true" aria-controls="palette-list" aria-activedescendant={items[active] ? `pi-${active}` : undefined}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(a + 1, items.length - 1)); }
            if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
            if (e.key === 'Enter' && items[active]) go(items[active]);
          }} />
      </div>
      <ul id="palette-list" role="listbox" className="palette-list">
        {items.length === 0 && <li className="muted" style={{ padding: 12 }}>Tidak ada yang cocok dengan "{q}".</li>}
        {items.map((i, n) => (
          <li key={i.hint + i.href} id={`pi-${n}`} role="option" aria-selected={n === active} onMouseEnter={() => setActive(n)} onClick={() => go(i)}>
            <Icon name={i.icon} size={16} /><span className="grow">{i.label}</span><span className="muted">{i.hint}</span>
          </li>
        ))}
      </ul>
      <div className="palette-foot muted">↑ ↓ pilih · Enter buka · Esc tutup</div>
    </dialog>
  );
}
