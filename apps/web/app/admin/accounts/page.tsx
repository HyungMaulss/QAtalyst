'use client';
import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase/client';
import { Icon } from '@/components/icons';
import { copyText, ErrorNote, Pending, toast, useLoad, withLoad } from '@/components/ui';
import { createAccount, resetPassword, setActive } from './actions';

type P = { id: string; email: string; full_name: string | null; role: string; active: boolean; created_at: string };
const ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
const initials = (u: P) => (u.full_name || u.email).split(/[\s@._-]+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('');
const ROLE: Record<string, string> = { user: 'Pengguna', admin: 'Superadmin' };
const day = (d: string) => new Date(d).toLocaleDateString('id-ID', { dateStyle: 'medium' });
const genPass = () => Array.from(crypto.getRandomValues(new Uint32Array(12)), (x) => ABC[x % ABC.length]).join('');

export default function Accounts() {
  const sb = supabase();
  const [q, setQ] = useState('');
  const [show, setShow] = useState<'all' | 'on' | 'off'>('all');
  const [me, setMe] = useState('');
  const [form, setForm] = useState(false);
  const [pass, setPass] = useState('');
  const [err, setErr] = useState('');
  const [once, setOnce] = useState<{ email: string; password: string; what: string } | null>(null);
  const [armed, setArmed] = useState<string | null>(null);
  useEffect(() => { sb.auth.getUser().then(({ data }) => setMe(data.user?.id ?? '')); }, [sb]);
  const term = q.trim().replace(/[,()%]/g, '');
  const users = useLoad<P[]>(() => {
    let x = sb.from('profiles').select('*').order('created_at', { ascending: false }).limit(200);
    if (term) x = x.or(`email.ilike.%${term}%,full_name.ilike.%${term}%`);
    return x;
  }, [term]);

  async function create(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const r = await withLoad(() => createAccount({ name: String(fd.get('name')), email: String(fd.get('email')), password: pass, role: String(fd.get('role')) }), 'Membuat akun');
    if (r.error) { setErr(r.error); return; }
    setForm(false); setErr('');
    setOnce({ email: r.email!, password: r.password!, what: 'Akun dibuat.' });
    users.reload();
  }
  async function reset(u: P) {
    if (armed !== u.id) { setArmed(u.id); setTimeout(() => setArmed((a) => (a === u.id ? null : a)), 4000); return; }
    setArmed(null);
    const r = await withLoad(() => resetPassword(u.id), 'Mereset kata sandi', u.email);
    if (r.error) toast(r.error); else setOnce({ email: r.email!, password: r.password!, what: 'Kata sandi direset.' });
  }
  async function toggle(u: P) {
    const r = await withLoad(() => setActive(u.id, !u.active), u.active ? 'Menonaktifkan akun' : 'Mengaktifkan akun', u.email);
    if (r.error) { toast(r.error); return; }
    users.reload();
    toast(u.active ? `${u.email} tidak bisa masuk lagi.` : `${u.email} aktif lagi.`, 'Urungkan', () => toggle({ ...u, active: !u.active }));
  }
  async function role(u: P, v: string) {
    const { error } = await withLoad(() => sb.from('profiles').update({ role: v }).eq('id', u.id), 'Mengubah peran', `${u.email} → ${ROLE[v]}`);
    if (error) { toast(`Gagal mengubah peran: ${error.message}`); return; }
    users.reload();
    toast(`${u.email} sekarang ${ROLE[v]}.`, 'Urungkan', () => role({ ...u, role: v }, u.role));
  }
  const all = users.data ?? [];
  const off = all.filter((u) => !u.active).length;
  const rows = show === 'all' ? all : all.filter((u) => u.active === (show === 'on'));

  return (
    <>
      <div className="toolbar">
        <input className="search" type="search" placeholder="Cari email atau nama" aria-label="Cari akun" value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="seg" role="group" aria-label="Tampilkan">
          {([['all', 'Semua'], ['on', 'Aktif'], ['off', `Nonaktif${off ? ` (${off})` : ''}`]] as const).map(([k, l]) => <button key={k} aria-pressed={show === k} onClick={() => setShow(k)}>{l}</button>)}
        </div>
        {users.data && <span className="note" role="status">{rows.length} akun</span>}
        <button className="btn go sm" onClick={() => { setForm(!form); setPass(genPass()); setErr(''); }} aria-expanded={form}><Icon name="plus" />Tambah akun</button>
      </div>
      {form && (
        <div className="modal" role="dialog" aria-modal="true" aria-labelledby="akun-baru" onKeyDown={(e) => e.key === 'Escape' && setForm(false)} onClick={(e) => e.target === e.currentTarget && setForm(false)}>
        <form className="mbox" onSubmit={create}>
          <h2 id="akun-baru">Akun baru</h2>
          <label className="f">Nama<input name="name" autoComplete="off" required autoFocus /></label>
          <label className="f">Email<input name="email" type="email" autoComplete="off" required /></label>
          <label className="f">Kata sandi awal
            <span className="pass-row">
              <input value={pass} onChange={(e) => setPass(e.target.value)} className="mono" autoComplete="off" spellCheck={false} minLength={8} required />
              <button type="button" className="ibtn" onClick={() => setPass(genPass())} aria-label="Buat kata sandi acak" title="Buat acak"><Icon name="dice" /></button>
            </span>
          </label>
          <label className="f">Peran<select name="role" defaultValue="user"><option value="user">Pengguna</option><option value="admin">Superadmin</option></select></label>
          <p className="note">Superadmin bisa membuat akun, mengatur menu, dan melihat log. Kata sandi awal ditampilkan sekali setelah akun dibuat.</p>
          {err && <p className="field-err" role="alert"><Icon name="alert" size={16} />{err}</p>}
          <div className="row"><button className="btn dark sm">Buat akun</button><button type="button" className="btn ghost sm" onClick={() => setForm(false)}>Batal</button></div>
        </form>
        </div>
      )}
      {once && (
        <div className="notice once" role="status">
          <span>{once.what} Berikan kata sandi ini ke <b>{once.email}</b>:</span>
          <code>{once.password}</code>
          <button className="copy" onClick={() => copyText(once.password, 'Kata sandi tersalin.')}><Icon name="copy" size={15} />Salin</button>
          <button className="ibtn x" onClick={() => setOnce(null)} aria-label="Tutup"><Icon name="x" size={16} /></button>
          <span className="note">Kata sandi ini tidak akan ditampilkan lagi. Minta pengguna menggantinya setelah masuk.</span>
        </div>
      )}
      <ErrorNote error={users.error} retry={users.reload} />
      <div className="table-wrap">
        {users.loading ? <Pending pad text="Memuat akun…" /> : !rows.length ? <p className="note tnote">{term ? `Tidak ada akun dengan email atau nama “${term}”.` : show === 'off' ? 'Tidak ada akun yang nonaktif.' : 'Belum ada akun.'}</p> : (
          <table className="rtable acct-t">
            <thead><tr><th>Akun</th><th>Peran</th><th>Status</th><th><span className="sr-only">Aksi</span></th></tr></thead>
            <tbody>{rows.map((u) => {
              const self = u.id === me;
              return (
                <tr key={u.id} className={u.active ? undefined : 'is-off'}>
                  <td className="wide"><div className="who"><span className="av" aria-hidden="true">{initials(u)}</span><div>
                    <b>{u.full_name || 'Tanpa nama'}</b>{self && <span className="tag warn">kamu</span>}<small className="mono">{u.email}</small><small className="mono">Dibuat {day(u.created_at)}</small>
                  </div></div></td>
                  <td data-label="Peran">{self
                    ? <span title="Peranmu sendiri tidak bisa diubah dari sini">{ROLE[u.role]}</span>
                    : <select aria-label={`Peran ${u.email}`} value={u.role} onChange={(e) => role(u, e.target.value)}><option value="user">Pengguna</option><option value="admin">Superadmin</option></select>}</td>
                  <td data-label="Status"><span className={u.active ? 'tag ok' : 'tag'}>{u.active ? 'Aktif' : 'Nonaktif'}</span></td>
                  <td className="wide"><div className="acts">
                    <button className="btn ghost sm" onClick={() => reset(u)}>{armed === u.id ? 'Klik lagi untuk reset' : 'Reset sandi'}</button>
                    {!self && <button className={u.active ? 'btn ghost sm' : 'btn soft sm'} onClick={() => toggle(u)}>{u.active ? 'Nonaktifkan' : 'Aktifkan lagi'}</button>}
                  </div></td>
                </tr>
              );
            })}</tbody>
          </table>
        )}
      </div>
    </>
  );
}
