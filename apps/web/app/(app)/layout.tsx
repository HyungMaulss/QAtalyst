import { redirect } from 'next/navigation';
import { serverClient } from '@/lib/supabase/server';
import { Shell } from '@/components/Shell';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const sb = await serverClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) redirect('/login');
  const { data: profile } = await sb.from('profiles').select('*, role:roles(*)').eq('id', user.id).single();
  if (!profile?.active) redirect('/login?inactive=1');
  const { data: aal } = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
  if (profile.role?.require_mfa && aal?.currentLevel !== 'aal2') redirect('/mfa');

  const [{ data: menus }, { data: perms }, { data: projects }] = await Promise.all([
    sb.from('menus').select('*').eq('active', true).order('sort'),
    sb.from('role_permissions').select('*, menu:menus(key)').eq('role_id', profile.role_id),
    sb.from('projects').select('*').order('name'),
  ]);
  const permMap = Object.fromEntries((perms ?? []).map((p: any) => [p.menu.key, p]));
  return <Shell profile={profile} menus={menus ?? []} perms={permMap} initialProjects={projects ?? []}>{children}</Shell>;
}
