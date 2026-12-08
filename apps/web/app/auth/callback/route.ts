import { NextResponse, type NextRequest } from 'next/server';
import { serverClient } from '@/lib/supabase/server';
import { afterLogin } from '@/lib/auth';

// Tujuan link verifikasi email, reset kata sandi, dan login Google (PKCE).
export async function GET(req: NextRequest) {
  const url = new URL(req.url);
  const code = url.searchParams.get('code');
  const sb = await serverClient();
  if (!code || (await sb.auth.exchangeCodeForSession(code)).error) return NextResponse.redirect(new URL('/login?error=1', url));
  return NextResponse.redirect(new URL(await afterLogin(sb, url.searchParams.get('next') ?? '/recorder'), url));
}
