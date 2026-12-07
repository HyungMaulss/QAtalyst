'use client';
import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase/client';

// AUTH-05: daftar atau verifikasi TOTP. Wajib untuk role dengan require_mfa (Super Admin, QA Lead).
export default function Mfa() {
  const [factorId, setFactorId] = useState<string>();
  const [qr, setQr] = useState<string>();
  const [secret, setSecret] = useState<string>();
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    (async () => {
      const sb = supabase();
      const { data } = await sb.auth.mfa.listFactors();
      const verified = data?.totp?.find((f) => f.status === 'verified');
      if (verified) return setFactorId(verified.id);
      for (const f of data?.all ?? []) if (f.factor_type === 'totp' && f.status !== 'verified') await sb.auth.mfa.unenroll({ factorId: f.id });
      const { data: en, error } = await sb.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'QAtalyst' });
      if (error) return setErr(error.message);
      setFactorId(en.id); setQr(en.totp.qr_code); setSecret(en.totp.secret);
    })();
  }, []);

  async function verify(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true); setErr('');
    const code = String(new FormData(e.currentTarget).get('code')).replace(/\s/g, '');
    const { error } = await supabase().auth.mfa.challengeAndVerify({ factorId: factorId!, code });
    setBusy(false);
    if (error) return setErr('Kode salah atau kedaluwarsa.');
    location.href = '/dashboard';
  }

  return (
    <div className="auth"><form className="box" onSubmit={verify}>
      <h1>Verifikasi dua langkah</h1>
      {qr ? <>
        <p className="muted">Pindai QR ini dengan aplikasi authenticator (Google Authenticator, 1Password, dll.), lalu masukkan kode 6 digit.</p>
        <img src={qr} alt="QR code TOTP" width={180} height={180} style={{ background: '#fff', padding: 8, borderRadius: 4 }} />
        <p className="muted">Atau masukkan kunci manual: <code>{secret}</code></p>
      </> : <p className="muted">Masukkan kode 6 digit dari aplikasi authenticator.</p>}
      <label className="f"><span>Kode</span><input name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,7}" required autoFocus /></label>
      {err && <div className="notice bad err" role="alert">{err}</div>}
      <button className="primary" disabled={!factorId || busy}>{busy ? 'Memeriksa…' : 'Verifikasi'}</button>
    </form></div>
  );
}
