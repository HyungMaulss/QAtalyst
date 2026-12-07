'use client';
import { useActionState, useEffect } from 'react';
import { supabase } from '@/lib/supabase/client';
import { useApp } from '@/components/Shell';
import { useLoad, fmtDate, Loading, ErrorNote } from '@/components/ui';
import { invite } from './actions';

export default function Accounts() {
  const { can, profile } = useApp();
  const sb = supabase();
  const users = useLoad(() => sb.from('profiles').select('*').order('created_at'), []);
  const roles = useLoad(() => sb.from('roles').select('id, name').order('name'), []);
  const [state, action, pending] = useActionState(invite, null as { error?: string; ok?: string } | null);
  useEffect(() => { if (state?.ok) users.reload(); }, [state]); // eslint-disable-line react-hooks/exhaustive-deps

  async function update(u: any, patch: any) {
    const { error } = await sb.from('profiles').update(patch).eq('id', u.id);
    if (error) alert(error.message); else users.reload();
  }
  const editable = can('accounts', 'edit');
  return (
    <main className="page">
      <div className="page-head"><div><h1>Master Akun</h1><p className="muted">Akun baru masuk lewat undangan email. Pendaftaran mandiri dimatikan di Supabase Auth.</p></div></div>
      {can('accounts', 'create') && (
        <form action={action} className="card grid g4" style={{ alignItems: 'end' }}>
          <label className="f"><span>Nama</span><input name="full_name" placeholder="Nama lengkap" /></label>
          <label className="f"><span>Email kantor</span><input name="email" type="email" required placeholder="email@kantor.id" /></label>
          <label className="f"><span>Role</span><select name="role_id" required>{(roles.data ?? []).map((r: any) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></label>
          <button className="primary" disabled={pending}>{pending ? 'Mengirim…' : 'Kirim undangan'}</button>
          {state?.error && <div className="notice bad err" style={{ gridColumn: '1/-1' }} role="alert">{state.error}</div>}
          {state?.ok && <div className="notice" style={{ gridColumn: '1/-1' }} role="status">{state.ok}</div>}
        </form>
      )}
      <ErrorNote error={users.error} />
      <section className="card">
        {users.loading ? <Loading what="akun" /> : (
          <div className="table-wrap"><table>
            <thead><tr><th>Nama</th><th>Email</th><th>Role</th><th>Status</th><th>Terdaftar</th></tr></thead>
            <tbody>{(users.data ?? []).map((u: any) => (
              <tr key={u.id}>
                <td>{u.full_name ?? '–'}{u.id === profile.id && <span className="tag" style={{ marginLeft: 6 }}>Anda</span>}</td>
                <td className="mono">{u.email}</td>
                <td><select aria-label={`Role ${u.email}`} disabled={!editable || u.id === profile.id} value={u.role_id ?? ''} onChange={(e) => update(u, { role_id: e.target.value })} style={{ width: 'auto' }}>
                  {(roles.data ?? []).map((r: any) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></td>
                <td><label className="row"><input type="checkbox" disabled={!editable || u.id === profile.id} checked={u.active} onChange={(e) => update(u, { active: e.target.checked })} /> {u.active ? 'Aktif' : 'Nonaktif'}</label></td>
                <td className="muted">{fmtDate(u.created_at)}</td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
      </section>
    </main>
  );
}
