'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Icon, Logo } from './icons';
import { logout } from '@/app/login/actions';
import { withLoad } from './ui';

export type Menu = { label: string; route: string; roles: string[] };
const initials = (n: string) => n.trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();

export function TopNav({ user, menus }: { user: { email: string; name: string; role: string } | null; menus: Menu[] }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const [um, setUm] = useState(false);
  const umRef = useRef<HTMLDivElement>(null);
  useEffect(() => { setOpen(false); setUm(false); }, [path]);
  useEffect(() => {
    const close = (e: MouseEvent) => { if (!umRef.current?.contains(e.target as Node)) setUm(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { setUm(false); setOpen(false); } };
    document.addEventListener('click', close);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('click', close); document.removeEventListener('keydown', esc); };
  }, []);
  const here = (r: string) => (r === '/' ? path === '/' : path.startsWith(r));
  return (
    <header className="top">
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
                  <Link role="menuitem" href="/akun"><Icon name="user" />Akun</Link>
                  {user.role === 'admin' && <Link role="menuitem" href="/admin"><Icon name="shield" />Admin</Link>}
                  <button role="menuitem" onClick={() => withLoad(() => logout(), 'Keluar')}><Icon name="out" />Keluar</button>
                </div>
              )}
            </div>
          ) : path !== '/login' && <Link className="btn dark sm" href={`/login?next=${encodeURIComponent(path)}`}>Masuk</Link>}
          <button className="ibtn menu-btn" onClick={() => setOpen(!open)} aria-label={open ? 'Tutup menu' : 'Buka menu'} aria-expanded={open} aria-controls="nav"><Icon name={open ? 'x' : 'menu'} size={22} /></button>
        </div>
      </div>
    </header>
  );
}
