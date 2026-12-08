'use client';
import { useState } from 'react';
import Link from 'next/link';
import { supabase } from '@/lib/supabase/client';
import { withLoad } from '@/components/ui';

export default function Forgot() {
  const [sent, setSent] = useState(false);
  const [err, setErr] = useState('');
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const email = String(new FormData(e.currentTarget).get('email')).trim();
    const { error } = await withLoad(() => supabase().auth.resetPasswordForEmail(email, { redirectTo: `${location.origin}/auth/callback?next=/reset` }), 'Mengirim');
    if (error) setErr(/rate|limit/i.test(error.message) ? 'Terlalu sering. Coba lagi beberapa menit lagi.' : error.message); else setSent(true);
  }
  return (
    <main className="auth-single"><form className="auth-box" onSubmit={submit}>
      <h1>Lupa kata sandi</h1>
      {sent ? <div className="notice" role="status">Kalau email itu terdaftar, link untuk membuat kata sandi baru sudah dikirim.</div> : <>
        <p className="muted">Kami kirim link untuk membuat kata sandi baru.</p>
        <label className="f">Email<input name="email" type="email" autoComplete="email" required autoFocus /></label>
        <p className="field-err" role="alert">{err}</p>
        <button className="btn dark block">Kirim link</button>
      </>}
      <Link href="/login" className="note">Kembali ke halaman masuk</Link>
    </form></main>
  );
}
