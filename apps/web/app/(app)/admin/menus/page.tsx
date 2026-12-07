'use client';
import { useState } from 'react';
import { supabase } from '@/lib/supabase/client';
import { useApp } from '@/components/Shell';
import { Icon } from '@/components/icons';
import { useLoad, Loading, ErrorNote } from '@/components/ui';

const ICONS = ['home', 'record', 'gauge', 'history', 'flask', 'folder', 'users', 'shield', 'menu', 'globe', 'list', 'dot'];

export default function Menus() {
  const { can } = useApp();
  const sb = supabase();
  const menus = useLoad(() => sb.from('menus').select('*').order('sort'), []);
  const [msg, setMsg] = useState('');
  const editable = can('menus', 'edit');

  async function save(e: React.FormEvent<HTMLFormElement>, m?: any) {
    e.preventDefault();
    const form = e.currentTarget, fd = new FormData(form);
    const row = { key: String(fd.get('key')).trim(), name: fd.get('name'), icon: fd.get('icon'), route: fd.get('route'), sort: Number(fd.get('sort')), active: fd.get('active') === 'on', parent_id: fd.get('parent_id') || null };
    const { error } = m ? await sb.from('menus').update(row).eq('id', m.id) : await sb.from('menus').insert(row);
    setMsg(error ? error.message : 'Menu disimpan. Muat ulang halaman untuk melihat sidebar baru.');
    if (!error) { menus.reload(); if (!m) form.reset(); }
  }
  const row = (m?: any) => (
    <form key={m?.id ?? 'new'} onSubmit={(e) => save(e, m)} className="row" style={{ flexWrap: 'nowrap', padding: '6px 0', borderBottom: '1px solid var(--line)' }}>
      <fieldset disabled={!editable} style={{ display: 'contents' }}>
        <span style={{ width: 24 }}><Icon name={m?.icon ?? 'dot'} /></span>
        <input aria-label="Key" name="key" defaultValue={m?.key} required placeholder="key" style={{ width: 110 }} className="mono" />
        <input aria-label="Nama" name="name" defaultValue={m?.name} required placeholder="Nama menu" />
        <select aria-label="Ikon" name="icon" defaultValue={m?.icon ?? 'dot'} style={{ width: 100 }}>{ICONS.map((i) => <option key={i}>{i}</option>)}</select>
        <input aria-label="Route" name="route" defaultValue={m?.route} required placeholder="/route" className="mono" />
        <select aria-label="Parent" name="parent_id" defaultValue={m?.parent_id ?? ''} style={{ width: 140 }}><option value="">Tanpa parent</option>{(menus.data ?? []).filter((x: any) => x.id !== m?.id).map((x: any) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
        <input aria-label="Urutan" name="sort" type="number" defaultValue={m?.sort ?? 200} style={{ width: 80 }} />
        <label className="row" style={{ flexWrap: 'nowrap' }}><input type="checkbox" name="active" defaultChecked={m?.active ?? true} /> Aktif</label>
        <button className="sm primary">{m ? 'Simpan' : 'Tambah'}</button>
        {m && can('menus', 'delete') && <button type="button" className="sm danger" aria-label={`Hapus ${m.name}`} onClick={async () => { if (!confirm(`Hapus menu ${m.name}?`)) return; const { error } = await sb.from('menus').delete().eq('id', m.id); setMsg(error?.message ?? 'Menu dihapus.'); menus.reload(); }}>Hapus</button>}
      </fieldset>
    </form>
  );
  return (
    <main className="page">
      <div className="page-head"><div><h1>Master Menu</h1><p className="muted">Sidebar dibangun dari tabel ini dan disaring menurut izin role. Urutan &lt; 60 tampil di grup Pengujian.</p></div></div>
      {msg && <div className="notice" role="status">{msg}</div>}
      <ErrorNote error={menus.error} />
      <section className="card table-wrap">{menus.loading ? <Loading what="menu" /> : <>{(menus.data ?? []).map((m: any) => row(m))}{editable && row()}</>}</section>
    </main>
  );
}
