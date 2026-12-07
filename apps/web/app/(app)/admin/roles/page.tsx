'use client';
import { useState } from 'react';
import { supabase } from '@/lib/supabase/client';
import { useApp } from '@/components/Shell';
import { useLoad, Loading, ErrorNote } from '@/components/ui';

const ACTIONS = [['view', 'Lihat'], ['create', 'Buat'], ['edit', 'Ubah'], ['delete', 'Hapus'], ['execute', 'Jalankan'], ['export', 'Export']] as const;

export default function Roles() {
  const { can } = useApp();
  const sb = supabase();
  const roles = useLoad(() => sb.from('roles').select('*').order('created_at'), []);
  const menus = useLoad(() => sb.from('menus').select('id, key, name').order('sort'), []);
  const [roleId, setRoleId] = useState<string>('');
  const role = (roles.data ?? []).find((r: any) => r.id === roleId) ?? roles.data?.[0];
  const perms = useLoad(() => sb.from('role_permissions').select('*').eq('role_id', role?.id ?? ''), [role?.id]);
  const [msg, setMsg] = useState('');
  const editable = can('roles', 'edit');

  async function toggle(menuId: string, action: string, value: boolean) {
    const cur = (perms.data ?? []).find((p: any) => p.menu_id === menuId) ?? { role_id: role.id, menu_id: menuId };
    const { error } = await sb.from('role_permissions').upsert({ ...cur, [`can_${action}`]: value });
    if (error) setMsg(error.message); else perms.reload();
  }
  async function saveRole(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const { error } = await sb.from('roles').update({ name: fd.get('name'), require_mfa: fd.get('mfa') === 'on', max_vus: Number(fd.get('vus')), max_duration_s: Number(fd.get('dur')) }).eq('id', role.id);
    setMsg(error ? error.message : 'Role disimpan.'); roles.reload();
  }
  const [adding, setAdding] = useState(false);
  async function addRole(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const name = String(new FormData(e.currentTarget).get('name') || '').trim();
    if (!name) return;
    const { data, error } = await sb.from('roles').insert({ name }).select('id').single();
    if (error) return setMsg(error.message);
    setAdding(false); await roles.reload(); setRoleId(data.id);
  }
  async function removeRole() {
    if (!confirm(`Hapus role ${role.name}? Akun dengan role ini kehilangan semua akses.`)) return;
    const { error } = await sb.from('roles').delete().eq('id', role.id);
    if (error) return setMsg(error.message.includes('foreign key') ? 'Role masih dipakai akun. Pindahkan akunnya dulu.' : error.message);
    setRoleId(''); roles.reload();
  }

  return (
    <main className="page">
      <div className="page-head"><div><h1>Master Role</h1><p className="muted">Izin per menu ditegakkan di database (Row Level Security), bukan hanya menyembunyikan tombol.</p></div>
        {editable && !adding && <button className="primary" onClick={() => setAdding(true)}>Role baru</button>}</div>
      {adding && <form className="card row" onSubmit={addRole}>
        <label className="f" style={{ flex: 1, maxWidth: 360 }}><span>Nama role baru</span><input name="name" required autoFocus placeholder="mis. QA Junior" /></label>
        <button className="primary" style={{ alignSelf: 'end' }}>Buat role</button><button type="button" className="ghost" style={{ alignSelf: 'end' }} onClick={() => setAdding(false)}>Batal</button>
      </form>}
      {msg && <div className="notice" role="status">{msg}</div>}
      <ErrorNote error={roles.error} />
      {roles.loading || !role ? <Loading what="role" /> : <>
        <div className="tabs" role="tablist">{roles.data!.map((r: any) => <button key={r.id} role="tab" aria-selected={r.id === role.id} onClick={() => setRoleId(r.id)}>{r.name}</button>)}</div>
        <form key={role.id} className="card grid g4" onSubmit={saveRole} style={{ alignItems: 'end' }}>
          <fieldset disabled={!editable} style={{ display: 'contents' }}>
            <label className="f"><span>Nama role</span><input name="name" defaultValue={role.name} required /></label>
            <label className="f"><span>Batas VU load test</span><input name="vus" type="number" min={0} defaultValue={role.max_vus} /></label>
            <label className="f"><span>Batas durasi load test (detik)</span><input name="dur" type="number" min={0} defaultValue={role.max_duration_s} /></label>
            <label className="row"><input type="checkbox" name="mfa" defaultChecked={role.require_mfa} /> Wajib MFA</label>
            <div className="row"><button className="primary sm">Simpan role</button>{can('roles', 'delete') && <button type="button" className="danger sm" onClick={removeRole}>Hapus role</button>}</div>
          </fieldset>
        </form>
        <section className="card table-wrap">
          <table>
            <thead><tr><th>Menu</th>{ACTIONS.map(([, l]) => <th key={l}>{l}</th>)}</tr></thead>
            <tbody>{(menus.data ?? []).map((m: any) => {
              const p: any = (perms.data ?? []).find((x: any) => x.menu_id === m.id) ?? {};
              return (
                <tr key={m.id}><td>{m.name} <span className="tag">{m.key}</span></td>
                  {ACTIONS.map(([a, l]) => <td key={a}><input type="checkbox" aria-label={`${l} ${m.name}`} disabled={!editable} checked={!!p[`can_${a}`]} onChange={(e) => toggle(m.id, a, e.target.checked)} /></td>)}</tr>
              );
            })}</tbody>
          </table>
        </section>
      </>}
    </main>
  );
}
