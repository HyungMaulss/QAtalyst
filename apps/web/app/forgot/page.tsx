'use client';
import { useState } from 'react';
import Link from 'next/link';
import { supabase } from '@/lib/supabase/client';

export default function Forgot() {
  const [sent, setSent] = useState(false);
  const [err, setErr] = useState('');
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const email = new FormData(e.currentTarget).get('email') as string;
    const { error } = await supabase().auth.resetPasswordForEmail(email, { redirectTo: `${location.origin}/auth/callback?next=/reset` });
    if (error) setErr(error.message); else setSent(true);
  }
  return (
    <div className="auth"><form className="box" onSubmit={submit}>
      <h1>Lupa password</h1>
      {sent ? <div className="notice">Jika email terdaftar, link reset sudah dikirim. Link berlaku 30 menit.</div> : <>
        <label className="f"><span>Email kantor</span><input name="email" type="email" required autoFocus /></label>
        {err && <div className="notice bad err" role="alert">{err}</div>}
        <button className="primary">Kirim link reset</button>
      </>}
      <Link href="/login" className="muted">Kembali ke login</Link>
    </form></div>
  );
}
