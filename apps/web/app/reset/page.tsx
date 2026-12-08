'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase/client';
import { toast, withLoad } from '@/components/ui';

export default function Reset() {
  const router = useRouter();
  const [err, setErr] = useState('');
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const pw = String(fd.get('pw'));
    if (pw.length < 8) return setErr('Kata sandi minimal 8 karakter.');
    if (pw !== fd.get('pw2')) return setErr('Kedua kata sandi tidak sama.');
    const { error } = await withLoad(() => supabase().auth.updateUser({ password: pw }), 'Menyimpan');
    if (error) return setErr(error.message);
    toast('Kata sandi baru disimpan.');
    router.replace('/recorder');
  }
  return (
    <main className="auth-single"><form className="auth-box" onSubmit={submit}>
      <h1>Kata sandi baru</h1>
      <label className="f">Kata sandi baru<input name="pw" type="password" autoComplete="new-password" placeholder="Minimal 8 karakter" required autoFocus /></label>
      <label className="f">Ulangi kata sandi<input name="pw2" type="password" autoComplete="new-password" required /></label>
      <p className="field-err" role="alert">{err}</p>
      <button className="btn dark block">Simpan kata sandi</button>
    </form></main>
  );
}
