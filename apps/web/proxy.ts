import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';

// Hanya halaman ini yang butuh akun; sisanya publik (BRD: tamu boleh merekam dan menyalin).
const PRIVATE = ['/tersimpan', '/akun', '/admin'];

export async function proxy(req: NextRequest) {
  // Domain proxy recorder tidak memakai sesi QAtalyst; rewrite di next.config.ts meneruskannya ke /pxh.
  const host = req.headers.get('x-forwarded-host') ?? req.headers.get('host');
  if (process.env.PROXY_ORIGIN && host === new URL(process.env.PROXY_ORIGIN).host) return NextResponse.next();
  // skipTrailingSlashRedirect aktif (untuk proxy), jadi pengalihan "/x/" ke "/x" dilakukan di sini.
  if (req.nextUrl.pathname.length > 1 && req.nextUrl.pathname.endsWith('/')) {
    return NextResponse.redirect(new URL(req.nextUrl.pathname.replace(/\/+$/, '') + req.nextUrl.search, req.url), 308);
  }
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
  // Selalu dipanggil agar token sesi diperbarui.
  const { data: { user } } = await sb.auth.getUser();
  const path = req.nextUrl.pathname;
  if (!user && PRIVATE.some((p) => path === p || path.startsWith(p + '/'))) {
    return NextResponse.redirect(new URL(`/login?next=${encodeURIComponent(path)}`, req.url));
  }
  if (user && path === '/login') return NextResponse.redirect(new URL(req.nextUrl.searchParams.get('next')?.startsWith('/') ? req.nextUrl.searchParams.get('next')! : '/recorder', req.url));
  return res;
}

export const config = { matcher: ['/((?!_next/static|_next/image|favicon.ico|icon.png|logo.png|latihan/|api/cron).*)'] };
