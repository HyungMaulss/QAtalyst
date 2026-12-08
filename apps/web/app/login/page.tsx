'use client';
import { useActionState, useEffect, useRef, useState, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { login, signup } from './actions';
import { supabase } from '@/lib/supabase/client';
import { Bugi } from '@/components/Bugi';
import { Icon } from '@/components/icons';

const TURNSTILE = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
const GOOGLE = process.env.NEXT_PUBLIC_GOOGLE_LOGIN === '1';
declare global { interface Window { turnstile?: { render: (el: HTMLElement, o: { sitekey: string }) => string; remove: (id: string) => void } } }

function Captcha() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let id = '';
    const mount = () => { if (ref.current && window.turnstile) id = window.turnstile.render(ref.current, { sitekey: TURNSTILE! }); };
    if (window.turnstile) mount();
    else {
      const s = document.createElement('script');
      s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
      s.async = true; s.onload = mount;
      document.head.appendChild(s);
    }
    return () => { if (id) window.turnstile?.remove(id); };
  }, []);
  return <div ref={ref} />;
}

function Form() {
  const sp = useSearchParams();
  const next = sp.get('next') ?? '/recorder';
  const [mode, setMode] = useState<'masuk' | 'daftar'>(sp.get('mode') === 'daftar' ? 'daftar' : 'masuk');
  const [ls, loginAct, loginPending] = useActionState(login, null);
  const [ss, signupAct, signupPending] = useActionState(signup, null);
  const [draft, setDraft] = useState(0);
  useEffect(() => {
    try { setDraft((JSON.parse(localStorage.getItem('qat_draft') ?? '{}').steps ?? []).filter((s: any) => s.locators?.length).length); } catch { /* draf rusak: abaikan */ }
  }, []);
  const info = sp.get('inactive') ? 'Akun ini dinonaktifkan admin.' : sp.get('error') ? 'Link tidak berlaku atau sudah dipakai. Coba masuk lagi.' : sp.get('deleted') ? 'Akunmu sudah dihapus.' : null;
  const st = mode === 'masuk' ? ls : ss;
  const pending = loginPending || signupPending;
  const google = () => supabase().auth.signInWithOAuth({ provider: 'google', options: { redirectTo: `${location.origin}/auth/callback?next=${encodeURIComponent(next)}` } });

  return (
    <div className="auth-box">
      <div className="seg" role="tablist" aria-label="Masuk atau daftar">
        <button role="tab" aria-selected={mode === 'masuk'} onClick={() => setMode('masuk')}>Masuk</button>
        <button role="tab" aria-selected={mode === 'daftar'} onClick={() => setMode('daftar')}>Daftar</button>
      </div>
      <div>
        <h1>{mode === 'daftar' ? 'Buat akun' : 'Masuk'}</h1>
        <p className="muted" style={{ marginTop: 6 }}>{mode === 'daftar' ? 'Gratis. Cukup nama, email, dan kata sandi.' : 'Untuk menyimpan sesi rekaman.'}</p>
      </div>
      {next.startsWith('/recorder') && draft > 0 && <div className="notice"><Icon name="check" /><span>Rekamanmu ({draft} locator) tetap ada. Setelah masuk, kamu kembali ke recorder.</span></div>}
      {info && <div className="notice bad" role="status">{info}</div>}
      {mode === 'daftar' && ss?.ok ? (
        <div className="notice" role="status"><Icon name="check" /><span>{ss.ok}</span></div>
      ) : (
        <form action={mode === 'masuk' ? loginAct : signupAct} className="stack" key={mode}>
          <input type="hidden" name="next" value={next} />
          {mode === 'daftar' && <label className="f">Nama<input name="name" autoComplete="name" required /></label>}
          <label className="f">Email<input name="email" type="email" autoComplete="email" placeholder="nama@email.com" required /></label>
          <label className="f">Kata sandi<input name="password" type="password" autoComplete={mode === 'daftar' ? 'new-password' : 'current-password'} placeholder={mode === 'daftar' ? 'Minimal 8 karakter' : ''} minLength={mode === 'daftar' ? 8 : undefined} required /></label>
          {mode === 'daftar' && TURNSTILE && <Captcha />}
          <p className="field-err" role="alert">{st?.error && <><Icon name="alert" size={16} />{st.error}</>}</p>
          <button className="btn dark block" disabled={pending}>{pending ? 'Memeriksa…' : mode === 'daftar' ? 'Buat akun' : 'Masuk'}</button>
          {mode === 'masuk' && <Link href="/forgot" className="note">Lupa kata sandi?</Link>}
        </form>
      )}
      {GOOGLE && <button className="btn ghost block" onClick={google}>Lanjut dengan Google</button>}
    </div>
  );
}

export default function LoginPage() {
  return (
    <main className="auth">
      <div className="auth-f"><Suspense><Form /></Suspense></div>
      <div className="auth-side">
        <div className="in">
          <div className="bugi-l"><Bugi /></div>
          <h2>Rekamanmu tetap di tempatnya</h2>
          <p>Setelah masuk, kamu kembali ke recorder dengan langkah yang sama.</p>
        </div>
      </div>
    </main>
  );
}
