'use client';
import { useActionState } from 'react';
import { deleteAccount } from './actions';
import { Icon } from '@/components/icons';

export function DeleteForm({ email }: { email: string }) {
  const [st, act, pending] = useActionState(deleteAccount, null);
  return (
    <form action={act} className="stack">
      <label className="f"><span>Ketik <code>{email}</code> untuk konfirmasi</span><input name="confirm" autoComplete="off" spellCheck={false} required /></label>
      {st?.error && <p className="field-err" role="alert"><Icon name="alert" size={16} />{st.error}</p>}
      <div><button className="btn danger" disabled={pending}><Icon name="trash" />{pending ? 'Menghapus…' : 'Hapus akun dan semua sesi'}</button></div>
    </form>
  );
}
