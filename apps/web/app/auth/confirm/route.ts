import { NextResponse, type NextRequest } from 'next/server';
import type { EmailOtpType } from '@supabase/supabase-js';
import { serverClient } from '@/lib/supabase/server';
import { afterLogin } from '@/lib/auth';

// Link email undangan/reset: template Supabase diarahkan ke /auth/confirm?token_hash={{ .TokenHash }}&type=invite&next=/reset
export async function GET(req: NextRequest) {
  const url = new URL(req.url);
  const token_hash = url.searchParams.get('token_hash');
  const type = url.searchParams.get('type') as EmailOtpType | null;
  const sb = await serverClient();
  if (!token_hash || !type || (await sb.auth.verifyOtp({ type, token_hash })).error) return NextResponse.redirect(new URL('/login?error=1', url));
  return NextResponse.redirect(new URL(await afterLogin(sb, url.searchParams.get('next') ?? '/reset'), url));
}
