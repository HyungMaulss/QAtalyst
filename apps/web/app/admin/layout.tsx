import { redirect } from 'next/navigation';
import { serverClient } from '@/lib/supabase/server';
import { AdminTabs } from './AdminTabs';

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const sb = await serverClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) redirect('/login?next=/admin');
  const { data: p } = await sb.from('profiles').select('role, active').eq('id', user.id).single();
  if (p?.role !== 'admin' || !p.active) redirect('/');
  return (
    <main className="wrap page">
      <div className="page-head"><h1>Admin</h1></div>
      <AdminTabs />
      {children}
    </main>
  );
}
