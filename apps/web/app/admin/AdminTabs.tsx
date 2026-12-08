'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

const TABS = [['/admin/accounts', 'Akun'], ['/admin/menus', 'Menu'], ['/admin/logs', 'Log']];
export function AdminTabs() {
  const path = usePathname();
  return <nav className="tabs" aria-label="Bagian admin">{TABS.map(([h, l]) => <Link key={h} href={h} aria-current={path.startsWith(h) ? 'page' : undefined}>{l}</Link>)}</nav>;
}
