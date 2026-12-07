'use client';
import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { supabase } from '@/lib/supabase/client';
import { logout } from '@/app/login/actions';
import { Icon } from './icons';
import { Bugi } from './Bugi';
import { AgentDialog } from './AgentDialog';
import { CommandPalette, openPalette } from './CommandPalette';

export const AGENT_VERSION = '0.1.0';
type Perm = { can_view: boolean; can_create: boolean; can_edit: boolean; can_delete: boolean; can_execute: boolean; can_export: boolean };
type Action = 'view' | 'create' | 'edit' | 'delete' | 'execute' | 'export';
type Ctx = {
  profile: any; can: (menu: string, action: Action) => boolean;
  projects: any[]; project: any | null; setProjectId: (id: string) => void; reloadProjects: () => Promise<void>;
  environments: any[]; environment: any | null; setEnvironmentId: (id: string) => void;
  agent: { online: boolean; version?: string; host?: string };
};
const AppCtx = createContext<Ctx>(null as any);
export const useApp = () => useContext(AppCtx);

const THEMES = ['system', 'light', 'dark'] as const;

export function Shell({ profile, menus, perms, initialProjects, children }: { profile: any; menus: any[]; perms: Record<string, Perm>; initialProjects: any[]; children: React.ReactNode }) {
  const path = usePathname();
  const [projects, setProjects] = useState(initialProjects);
  const [projectId, setPid] = useState<string>('');
  const [environments, setEnvs] = useState<any[]>([]);
  const [envId, setEnvId] = useState('');
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [theme, setTheme] = useState<string>(profile.theme);
  const [focus, setFocus] = useState<boolean>(profile.focus_mode);
  const [agent, setAgent] = useState<Ctx['agent']>({ online: false });
  const agentDlg = useRef<HTMLDialogElement>(null);
  const paletteDlg = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const open = () => agentDlg.current?.showModal();
    window.addEventListener('qa-agent', open);
    return () => window.removeEventListener('qa-agent', open);
  }, []);

  useEffect(() => {
    const saved = localStorage.getItem('qa_project');
    setPid(projects.find((p) => p.id === saved)?.id ?? projects[0]?.id ?? '');
    setCollapsed(localStorage.getItem('qa_collapsed') === '1');
  }, [projects]);

  useEffect(() => {
    if (!projectId) { setEnvs([]); return; }
    supabase().from('environments').select('*').eq('project_id', projectId).order('name').then(({ data }) => {
      setEnvs(data ?? []);
      const saved = localStorage.getItem('qa_env_' + projectId);
      setEnvId(data?.find((e) => e.id === saved)?.id ?? data?.[0]?.id ?? '');
    });
  }, [projectId]);

  // Status Agent lewat Supabase Realtime Presence.
  useEffect(() => {
    const ch = supabase().channel('agents', { config: { presence: { key: profile.id } } });
    ch.on('presence', { event: 'sync' }, () => {
      const mine = (ch.presenceState()[profile.id] as any[] | undefined)?.[0];
      setAgent(mine ? { online: true, version: mine.version, host: mine.host } : { online: false });
    }).subscribe();
    return () => { supabase().removeChannel(ch); };
  }, [profile.id]);

  useEffect(() => { setMobileOpen(false); }, [path]);

  const ctx = useMemo<Ctx>(() => ({
    profile,
    can: (menu, action) => !!perms[menu]?.[`can_${action}` as keyof Perm],
    projects, project: projects.find((p) => p.id === projectId) ?? null,
    setProjectId: (id) => { localStorage.setItem('qa_project', id); setPid(id); },
    reloadProjects: async () => { const { data } = await supabase().from('projects').select('*').order('name'); setProjects(data ?? []); },
    environments, environment: environments.find((e) => e.id === envId) ?? null,
    setEnvironmentId: (id) => { localStorage.setItem('qa_env_' + projectId, id); setEnvId(id); },
    agent,
  }), [profile, perms, projects, projectId, environments, envId, agent]);

  async function cycleTheme() {
    const next = THEMES[(THEMES.indexOf(theme as any) + 1) % 3];
    setTheme(next);
    if (next === 'system') document.documentElement.removeAttribute('data-theme'); else document.documentElement.dataset.theme = next;
    document.cookie = `qa_theme=${next}; path=/; max-age=31536000; samesite=lax`;
    await supabase().from('profiles').update({ theme: next }).eq('id', profile.id);
  }
  async function changeFocus(v: boolean) {
    setFocus(v);
    await supabase().from('profiles').update({ focus_mode: v }).eq('id', profile.id);
  }

  const visible = menus.filter((m) => perms[m.key]?.can_view);
  // shortcut: grup sidebar ditentukan dari urutan menu (sort < 60 = Pengujian), ganti ke parent_id bila menu bertingkat dibutuhkan.
  const groups = [['Pengujian', visible.filter((m) => m.sort < 60)], ['Pengaturan', visible.filter((m) => m.sort >= 60)]] as const;
  const current = menus.filter((m) => path.startsWith(m.route)).sort((a, b) => b.route.length - a.route.length)[0];
  const denied = current && !perms[current.key]?.can_view;

  return (
    <AppCtx.Provider value={ctx}>
      <div className={`shell ${collapsed ? 'collapsed' : ''}`}>
        <aside className={`side ${mobileOpen ? 'open' : ''}`} id="sidebar" onKeyDown={(e) => e.key === 'Escape' && setMobileOpen(false)}>
          <div className="brand"><img src="/logo.png" alt="" width={26} height={26} /><span>QAtalyst</span></div>
          <nav className="nav" aria-label="Menu utama">
            {groups.map(([g, items]) => items.length > 0 && (
              <div key={g} style={{ display: 'contents' }}>
                <div className="group">{g}</div>
                {items.map((m) => {
                  const external = m.route.endsWith('.html');
                  const active = !external && path.startsWith(m.route);
                  return external
                    ? <a key={m.id} href={m.route} target="_blank" rel="noreferrer" title={m.name}><Icon name={m.icon} /><span className="label">{m.name}</span></a>
                    : <Link key={m.id} href={m.route} aria-current={active ? 'page' : undefined} title={m.name}><Icon name={m.icon} /><span className="label">{m.name}</span></Link>;
                })}
              </div>
            ))}
          </nav>
          <div className="side-foot">
            <button className="ghost collapse-btn" style={{ width: '100%' }} aria-expanded={!collapsed} aria-controls="sidebar"
              onClick={() => { localStorage.setItem('qa_collapsed', collapsed ? '0' : '1'); setCollapsed(!collapsed); }}>
              <span style={{ transform: collapsed ? 'rotate(180deg)' : undefined, display: 'inline-flex' }}><Icon name="chevron" /></span>
              {!collapsed && 'Ciutkan'}
            </button>
          </div>
        </aside>
        <div style={{ minWidth: 0 }}>
          <header className="top">
            <button className="ghost menu-btn" aria-label="Buka menu" aria-expanded={mobileOpen} aria-controls="sidebar" onClick={() => setMobileOpen(!mobileOpen)}><Icon name="menu" /></button>
            <select aria-label="Project aktif" value={projectId} onChange={(e) => ctx.setProjectId(e.target.value)}>
              {projects.length === 0 && <option value="">Belum ada project</option>}
              {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
            <select className="hide-sm" aria-label="Environment aktif" value={envId} onChange={(e) => ctx.setEnvironmentId(e.target.value)} style={{ minWidth: 120 }}>
              {environments.length === 0 && <option value="">Tanpa environment</option>}
              {environments.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
            </select>
            <button className="search-btn hide-sm" onClick={openPalette} aria-label="Cari cepat (Ctrl+K)"><Icon name="search" size={16} /><span>Cari…</span><kbd>Ctrl K</kbd></button>
            <span className="grow" />
            <button className={`agent-pill ${agent.online ? 'on' : ''}`} onClick={() => agentDlg.current?.showModal()} title={agent.online ? `Agent v${agent.version} di ${agent.host}` : 'Klik untuk panduan menyambungkan Agent'}>
              <span className="dot" aria-hidden="true" />
              <span className="hide-sm">{agent.online ? (agent.version !== AGENT_VERSION ? `Agent v${agent.version}: perbarui` : 'Agent tersambung') : 'Hubungkan Agent'}</span>
              <span className="sr-only">{agent.online ? 'Agent tersambung' : 'Agent tidak tersambung'}</span>
            </button>
            <button className="ghost icon-btn" onClick={cycleTheme} aria-label={`Tema: ${{ system: 'ikuti sistem', light: 'terang', dark: 'gelap' }[theme]}. Klik untuk ganti`} title={`Tema: ${{ system: 'ikuti sistem', light: 'terang', dark: 'gelap' }[theme]}`}>
              <Icon name={theme === 'dark' ? 'moon' : theme === 'light' ? 'sun' : 'auto'} />
            </button>
            <details style={{ position: 'relative' }}>
              <summary className="btn ghost avatar-btn" style={{ listStyle: 'none' }}><span className="avatar" aria-hidden="true">{(profile.full_name ?? profile.email).split(' ').map((w: string) => w[0]).slice(0, 2).join('').toUpperCase()}</span><span className="hide-sm">{profile.full_name ?? profile.email}</span></summary>
              <div className="card stack" style={{ position: 'absolute', right: 0, top: 44, width: 240, zIndex: 10 }}>
                <div><strong>{profile.full_name}</strong><p className="muted">{profile.email} · {profile.role?.name}</p></div>
                <Link href="/mfa" className="btn sm">Atur verifikasi dua langkah</Link>
                <form action={logout}><button className="sm" style={{ width: '100%' }}><Icon name="logout" size={16} />Keluar</button></form>
              </div>
            </details>
          </header>
          {denied
            ? <main className="page"><div className="card empty"><h1>Tidak punya akses</h1><p>Role {profile.role?.name} tidak punya izin melihat {current.name}. Minta Super Admin mengubah izin role di Master Role.</p></div></main>
            : children}
        </div>
      </div>
      <Bugi focus={focus} onFocusChange={changeFocus} />
      <AgentDialog dialogRef={agentDlg} agent={agent} />
      <CommandPalette dialogRef={paletteDlg} menus={visible} can={ctx.can} projectId={projectId} />
    </AppCtx.Provider>
  );
}
