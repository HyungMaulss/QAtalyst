'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Icon, Logo } from './icons';
import { logout } from '@/app/login/actions';
import { toast, withLoad } from './ui';
import { supabase } from '@/lib/supabase/client';

export type Menu = { label: string; route: string; roles: string[] };
const initials = (n: string) => n.trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();

export function TopNav({ user, menus }: { user: { email: string; name: string; role: string } | null; menus: Menu[] }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const [um, setUm] = useState(false);
  const [pw, setPw] = useState(false);
  const [float, setFloat] = useState(false);
  const umRef = useRef<HTMLDivElement>(null);
  useEffect(() => { setOpen(false); setUm(false); }, [path]);
  useEffect(() => {
    const close = (e: MouseEvent) => { if (!umRef.current?.contains(e.target as Node)) setUm(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { setUm(false); setOpen(false); } };
    document.addEventListener('click', close);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('click', close); document.removeEventListener('keydown', esc); };
  }, []);
  // Setelah digulir, bar berubah jadi pil melayang di tengah; di puncak halaman tetap bar statis.
  useEffect(() => {
    const on = () => setFloat(window.scrollY > 24);
    on();
    window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, []);
  const here = (r: string) => (r === '/' ? path === '/' : path.startsWith(r));
  return (
    <header className={`top${float ? ' float' : ''}`}>
      <div className="wrap">
        <Link className="brand" href="/" aria-label="QAtalyst, beranda"><Logo />QAtalyst</Link>
        <nav className={`nav${open ? ' open' : ''}`} id="nav" aria-label="Menu utama">
          {menus.map((m) => <Link key={m.route} href={m.route} aria-current={here(m.route) ? 'page' : undefined}>{m.label}</Link>)}
        </nav>
        <div className="auth-area">
          {user ? (
            <div className="um" ref={umRef}>
              <button className="btn ghost sm" onClick={() => setUm(!um)} aria-expanded={um} aria-haspopup="menu">
                <span className="av" aria-hidden="true">{initials(user.name)}</span><span className="um-name">{user.name.split(' ')[0]}</span>
              </button>
              {um && (
                <div className="um-menu" role="menu">
                  <div className="um-head">{user.email}</div>
                  <Link role="menuitem" href="/tersimpan"><Icon name="folder" />Tersimpan</Link>
                  {user.role === 'admin' && <Link role="menuitem" href="/admin/accounts"><Icon name="shield" />Kelola akun</Link>}
                  <button role="menuitem" onClick={() => { setUm(false); setPw(true); }}><Icon name="key" />Ganti kata sandi</button>
                  <Link role="menuitem" href="/akun"><Icon name="user" />Akun</Link>
                  <button role="menuitem" onClick={() => withLoad(() => logout(), 'Keluar dari akun')}><Icon name="out" />Keluar</button>
                </div>
              )}
            </div>
          ) : path !== '/login' && <Link className="btn ghost sm" href={`/login?next=${encodeURIComponent(path)}`}>Masuk</Link>}
          <button className="ibtn menu-btn" onClick={() => setOpen(!open)} aria-label={open ? 'Tutup menu' : 'Buka menu'} aria-expanded={open} aria-controls="nav"><Icon name={open ? 'x' : 'menu'} size={22} /></button>
        </div>
      </div>
      {pw && <ChangePassword onClose={() => setPw(false)} />}
    </header>
  );
}

// AUT-03: pengguna mengganti kata sandinya sendiri (mis. setelah menerima kata sandi awal dari admin).
function ChangePassword({ onClose }: { onClose: () => void }) {
  const [err, setErr] = useState('');
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const a = String(fd.get('a')), b = String(fd.get('b'));
    if (a.length < 8) return setErr('Minimal 8 karakter.');
    if (a !== b) return setErr('Kedua kata sandi belum sama.');
    const { error } = await withLoad(() => supabase().auth.updateUser({ password: a }), 'Mengganti kata sandi');
    if (error) return setErr(/same|different/i.test(error.message) ? 'Kata sandi baru harus berbeda dari yang lama.' : error.message);
    onClose();
    toast('Kata sandi diganti.');
  }
  return (
    <div className="modal" role="dialog" aria-modal="true" aria-labelledby="pw-t" onKeyDown={(e) => e.key === 'Escape' && onClose()} onClick={(e) => e.target === e.currentTarget && onClose()}>
      <form className="mbox" onSubmit={submit}>
        <h2 id="pw-t">Ganti kata sandi</h2>
        <label className="f">Kata sandi baru<input name="a" type="password" autoComplete="new-password" placeholder="Minimal 8 karakter" required autoFocus /></label>
        <label className="f">Ulangi kata sandi<input name="b" type="password" autoComplete="new-password" required /></label>
        <p className="field-err" role="alert">{err && <><Icon name="alert" size={16} />{err}</>}</p>
        <div className="row"><button className="btn dark sm">Simpan</button><button type="button" className="btn ghost sm" onClick={onClose}>Batal</button></div>
      </form>
    </div>
  );
}
