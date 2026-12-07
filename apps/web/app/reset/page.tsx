'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase/client';

export default function Reset() {
  const router = useRouter();
  const [err, setErr] = useState('');
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const pw = fd.get('pw') as string;
    if (pw.length < 10) return setErr('Password minimal 10 karakter.');
    if (pw !== fd.get('pw2')) return setErr('Konfirmasi password tidak sama.');
    const { error } = await supabase().auth.updateUser({ password: pw });
    if (error) return setErr(error.message);
    router.replace('/dashboard');
  }
  return (
    <div className="auth"><form className="box" onSubmit={submit}>
      <h1>Buat password baru</h1>
      <label className="f"><span>Password baru (min. 10 karakter)</span><input name="pw" type="password" autoComplete="new-password" required autoFocus /></label>
      <label className="f"><span>Ulangi password</span><input name="pw2" type="password" autoComplete="new-password" required /></label>
      {err && <div className="notice bad err" role="alert">{err}</div>}
      <button className="primary">Simpan password</button>
    </form></div>
  );
}
