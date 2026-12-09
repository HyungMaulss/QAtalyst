import type { Metadata } from 'next';
import { Plus_Jakarta_Sans, IBM_Plex_Mono } from 'next/font/google';
import { serverClient } from '@/lib/supabase/server';
import { TopNav, type Menu } from '@/components/TopNav';
import { Feedback } from '@/components/ui';
import './globals.css';

const jakarta = Plus_Jakarta_Sans({ subsets: ['latin'], weight: ['400', '500', '600', '700', '800'], variable: '--font-jakarta' });
const mono = IBM_Plex_Mono({ subsets: ['latin'], weight: ['400', '500', '600'], variable: '--font-mono' });

export const metadata: Metadata = {
  title: 'QAtalyst',
  description: 'Rekam klik di browser, salin locator untuk Playwright, Cypress, atau Selenium.',
  icons: { icon: '/icon.png' },
};

const FALLBACK: Menu[] = [{ label: 'Beranda', route: '/', roles: ['guest', 'user', 'admin'] }, { label: 'Recorder', route: '/recorder', roles: ['guest', 'user', 'admin'] }, { label: 'Load test', route: '/load', roles: ['guest', 'user', 'admin'] }];

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  let user: { email: string; name: string; role: string } | null = null;
  let menus = FALLBACK;
  try {
    const sb = await serverClient();
    const [{ data: { user: u } }, m] = await Promise.all([sb.auth.getUser(), sb.from('menus').select('label, route, roles').eq('active', true).order('sort')]);
    if (m.data?.length) menus = m.data;
    if (u) {
      const { data: p } = await sb.from('profiles').select('full_name, role, active').eq('id', u.id).single();
      if (p?.active) user = { email: u.email ?? '', name: p.full_name || u.email?.split('@')[0] || 'Akun', role: p.role };
    }
  } catch { /* Supabase belum dikonfigurasi: tampil sebagai tamu */ }
  const role = user?.role ?? 'guest';
  return (
    <html lang="id" className={`${jakarta.variable} ${mono.variable}`}>
      <body>
        {/* Dua bentuk tipis di belakang semua halaman aplikasi; beranda punya bentuknya sendiri. */}
        <div className="bg-shapes" aria-hidden="true"><i /><i /></div>
        <div id="app">
          <TopNav user={user} menus={menus.filter((m) => m.roles.includes(role))} />
          {children}
        </div>
        <Feedback />
      </body>
    </html>
  );
}
