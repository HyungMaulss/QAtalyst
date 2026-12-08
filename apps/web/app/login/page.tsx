'use client';
import { useActionState, useEffect, useState, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { login } from './actions';
import { Bugi } from '@/components/Bugi';
import { Icon } from '@/components/icons';

function Form() {
  const sp = useSearchParams();
  const next = sp.get('next') ?? '/recorder';
  const [st, act, pending] = useActionState(login, null);
  const [draft, setDraft] = useState(0);
  useEffect(() => {
    try { setDraft((JSON.parse(localStorage.getItem('qat_draft') ?? '{}').steps ?? []).filter((s: any) => s.locators?.length).length); } catch { /* draf rusak: abaikan */ }
  }, []);
  const info = sp.get('inactive') ? 'Akun ini dinonaktifkan. Hubungi admin.' : sp.get('deleted') ? 'Akunmu sudah dihapus.' : null;
  return (
    <div className="auth-box">
      <div>
        <h1>Masuk</h1>
        <p className="muted" style={{ marginTop: 6 }}>Akun dibuat oleh admin. Belum punya akun? Hubungi admin.</p>
      </div>
      {next.startsWith('/recorder') && draft > 0 && <div className="notice"><Icon name="check" /><span>Rekamanmu ({draft} locator) tetap ada. Setelah masuk, kamu kembali ke recorder.</span></div>}
      {info && <div className="notice bad" role="status">{info}</div>}
      <form action={act} className="stack">
        <input type="hidden" name="next" value={next} />
        <label className="f">Email<input name="email" type="email" autoComplete="email" placeholder="nama@email.com" required autoFocus /></label>
        <label className="f">Kata sandi<input name="password" type="password" autoComplete="current-password" required /></label>
        <p className="field-err" role="alert">{st?.error && <><Icon name="alert" size={16} />{st.error}</>}</p>
        <button className="btn dark block" disabled={pending}>{pending ? 'Memeriksa…' : 'Masuk'}</button>
      </form>
      <p className="note">Lupa kata sandi? Minta admin untuk meresetnya.</p>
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
          <h2>Draf rekamanmu ikut terbawa</h2>
          <p>Setelah masuk, kamu kembali ke recorder dengan langkah yang sama dan bisa langsung menyimpannya.</p>
        </div>
      </div>
    </main>
  );
}
