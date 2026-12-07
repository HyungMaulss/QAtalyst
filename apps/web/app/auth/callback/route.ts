import { NextResponse, type NextRequest } from 'next/server';
import { serverClient } from '@/lib/supabase/server';
import { afterLogin } from '@/lib/auth';

export async function GET(req: NextRequest) {
  const url = new URL(req.url);
  const code = url.searchParams.get('code');
  const next = url.searchParams.get('next') ?? '/dashboard';
  const sb = await serverClient();
  if (!code || (await sb.auth.exchangeCodeForSession(code)).error) return NextResponse.redirect(new URL('/login?error=1', url));
  const { data: { user } } = await sb.auth.getUser();
  const domain = process.env.NEXT_PUBLIC_ALLOWED_EMAIL_DOMAIN;
  // AUTH-02: akun Google di luar domain kantor ditolak.
  if (user?.app_metadata?.provider === 'google' && domain && !user.email?.toLowerCase().endsWith('@' + domain.toLowerCase())) {
    await sb.auth.signOut();
    return NextResponse.redirect(new URL('/login?domain=1', url));
  }
  return NextResponse.redirect(new URL(await afterLogin(sb, next), url));
}
