import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';

const PUBLIC = ['/login', '/forgot', '/reset', '/auth', '/playground', '/api/ingest', '/api/demo', '/api/cron'];
const HOURS = Number(process.env.SESSION_HOURS || 8);

export async function proxy(req: NextRequest) {
  let res = NextResponse.next({ request: req });
  const sb = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll: () => req.cookies.getAll(),
      setAll: (list) => {
        list.forEach(({ name, value }) => req.cookies.set(name, value));
        res = NextResponse.next({ request: req });
        list.forEach(({ name, value, options }) => res.cookies.set(name, value, options));
      },
    },
  });
  const { data: { user } } = await sb.auth.getUser();
  const path = req.nextUrl.pathname;
  const isPublic = path === '/' || PUBLIC.some((p) => path.startsWith(p));

  if (user) {
    // AUTH-06: sesi dibatasi SESSION_HOURS sejak login, walau refresh token masih berlaku.
    const at = Number(req.cookies.get('qa_auth_at')?.value || 0);
    if (!at || Date.now() - at > HOURS * 3600_000) {
      await sb.auth.signOut();
      const r = NextResponse.redirect(new URL('/login?expired=1', req.url));
      res.cookies.getAll().forEach((c) => r.cookies.set(c));
      r.cookies.delete('qa_auth_at');
      return r;
    }
    if (path === '/' || path === '/login') return NextResponse.redirect(new URL('/dashboard', req.url));
  } else if (!isPublic) {
    return NextResponse.redirect(new URL(`/login?next=${encodeURIComponent(path)}`, req.url));
  }
  return res;
}

export const config = { matcher: ['/((?!_next/static|_next/image|favicon.ico|icon.png|logo.png).*)'] };
