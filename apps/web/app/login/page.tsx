'use client';
import { useActionState, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { login } from './actions';
import { supabase } from '@/lib/supabase/client';

const DOMAIN = process.env.NEXT_PUBLIC_ALLOWED_EMAIL_DOMAIN;

function LoginForm() {
  const sp = useSearchParams();
  const [state, action, pending] = useActionState(login, null as { error?: string } | null);
  const info = sp.get('expired') ? 'Sesi berakhir. Silakan masuk lagi.' : sp.get('inactive') ? 'Akun dinonaktifkan. Hubungi Super Admin.' : sp.get('domain') ? `Gunakan akun Google @${DOMAIN}.` : sp.get('error') ? 'Login gagal. Coba lagi.' : null;
  const google = () => supabase().auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: `${location.origin}/auth/callback?next=${encodeURIComponent(sp.get('next') ?? '/dashboard')}`, queryParams: { hd: DOMAIN!, prompt: 'select_account' } },
  });
  return (
    <form action={action} className="box">
      <Link href="/" className="logo" style={{ textDecoration: 'none' }} aria-label="QAtalyst, kembali ke beranda"><img src="/logo.png" alt="" width={36} height={36} />QAtalyst</Link>
      <p className="muted">Masuk untuk merekam, menjalankan, dan melihat hasil test.</p>
      {info && <div className="notice">{info}</div>}
      <input type="hidden" name="next" value={sp.get('next') ?? '/dashboard'} />
      <label className="f"><span>Email kantor</span><input name="email" type="email" autoComplete="username" required autoFocus /></label>
      <label className="f"><span>Password</span><input name="password" type="password" autoComplete="current-password" required /></label>
      {state?.error && <div className="notice bad err" role="alert">{state.error}</div>}
      <button className="primary" disabled={pending}>{pending ? 'Memeriksa…' : 'Masuk'}</button>
      {DOMAIN && <button type="button" onClick={google}>Masuk dengan Google (@{DOMAIN})</button>}
      <Link href="/forgot" className="muted">Lupa password?</Link>
    </form>
  );
}

export default function LoginPage() {
  return <div className="auth"><Suspense><LoginForm /></Suspense></div>;
}
