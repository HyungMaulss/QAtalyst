'use client';
import { useActionState, useEffect, useState, Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { login } from './actions';
import { Bugi } from '@/components/Bugi';
import { Icon } from '@/components/icons';
import { usePendingLoad } from '@/components/ui';
import './login.css';

function Form() {
  const sp = useSearchParams();
  const next = sp.get('next') ?? '/recorder';
  const [st, act, pending] = useActionState(login, null);
  usePendingLoad(pending, 'Memeriksa akun', 'Setelah berhasil, kamu langsung diarahkan');
  const [draft, setDraft] = useState(0);
  const [show, setShow] = useState(false);
  useEffect(() => {
    try { setDraft((JSON.parse(localStorage.getItem('qat_draft') ?? '{}').steps ?? []).filter((s: any) => s.locators?.length).length); } catch { /* draf rusak: abaikan */ }
  }, []);
  const info = sp.get('inactive') ? 'Akun ini dinonaktifkan. Hubungi admin.' : sp.get('deleted') ? 'Akunmu sudah dihapus.' : null;
  return (
    <section className="card login-card" aria-labelledby="masuk">
      <h1 id="masuk">Masuk</h1>
      <p className="muted">Akun dibuat oleh admin. Kalau belum punya, minta admin membuatkannya.</p>
      {next.startsWith('/recorder') && draft > 0 && <div className="notice"><Icon name="check" /><span>Rekamanmu ({draft} locator) tetap ada. Setelah masuk, kamu kembali ke recorder.</span></div>}
      {info && <div className="notice bad" role="status">{info}</div>}
      <form action={act} className="stack">
        <input type="hidden" name="next" value={next} />
        <label className="f">Email<input name="email" type="email" autoComplete="email" placeholder="nama@email.com" required autoFocus /></label>
        <div className="pw">
          <label className="f">Kata sandi<input id="pw" name="password" type={show ? 'text' : 'password'} autoComplete="current-password" required /></label>
          <button type="button" className="pw-t" aria-controls="pw" aria-pressed={show} onClick={() => setShow(!show)}>{show ? 'Sembunyikan' : 'Tampilkan'}</button>
        </div>
        {st?.error && <p className="field-err" role="alert"><Icon name="alert" size={16} />{st.error}</p>}
        <button className="btn dark block" disabled={pending}>{pending ? 'Memeriksa…' : 'Masuk'}</button>
      </form>
      <p className="note">Lupa kata sandi? Admin bisa meresetnya dari halaman Kelola akun.</p>
    </section>
  );
}

export default function LoginPage() {
  return (
    <main className="wrap login">
      <Suspense><Form /></Suspense>
      <aside className="login-aside">
        <div className="bugi-s"><Bugi /></div>
        <h2>Recorder bisa dipakai tanpa akun</h2>
        <p>Akun dipakai untuk menyimpan rekaman. Setelah masuk:</p>
        <ul>
          <li>Sesi tersimpan di menu Tersimpan. Tanpa akun, hanya draf terakhir yang tertinggal di browser ini.</li>
          <li>Sesi yang sama bisa dibuka dari perangkat lain.</li>
          <li>Draf yang sedang kamu rekam ikut terbawa.</li>
        </ul>
        <Link className="btn ghost sm" href="/recorder">Lanjut tanpa akun</Link>
      </aside>
    </main>
  );
}
