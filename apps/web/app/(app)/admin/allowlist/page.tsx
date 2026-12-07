'use client';
import { useState } from 'react';
import { supabase } from '@/lib/supabase/client';
import { useApp } from '@/components/Shell';
import { useLoad, fmtDate, Loading, ErrorNote } from '@/components/ui';

export default function Allowlist() {
  const { can } = useApp();
  const sb = supabase();
  const list = useLoad(() => sb.from('domain_allowlist').select('*').order('domain'), []);
  const [msg, setMsg] = useState<{ bad?: boolean; text: string } | null>(null);

  async function add(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget, fd = new FormData(form);
    const domain = String(fd.get('domain')).trim().toLowerCase().replace(/^https?:\/\//, '').replace(/[/:].*$/, '');
    const { error } = await sb.from('domain_allowlist').insert({ domain, note: fd.get('note') || null });
    setMsg(error ? { bad: true, text: error.code === '23505' ? 'Domain sudah ada.' : error.message } : { text: `${domain} dan semua subdomainnya diizinkan untuk load test.` });
    if (!error) { form.reset(); list.reload(); }
  }
  return (
    <main className="page">
      <div className="page-head"><div><h1>Allowlist Domain</h1><p className="muted">Load test hanya boleh menyasar domain ini dan subdomainnya. Diperiksa di database saat job dibuat.</p></div></div>
      {can('allowlist', 'edit') && (
        <form className="card grid g3" onSubmit={add} style={{ alignItems: 'end' }}>
          <label className="f"><span>Domain</span><input name="domain" required placeholder="staging.aplikasi.id" className="mono" /></label>
          <label className="f"><span>Catatan</span><input name="note" placeholder="Staging tim web" /></label>
          <button className="primary">Tambah domain</button>
        </form>
      )}
      {msg && <div className={`notice ${msg.bad ? 'bad err' : ''}`} role={msg.bad ? 'alert' : 'status'}>{msg.text}</div>}
      <ErrorNote error={list.error} />
      <section className="card">
        {list.loading ? <Loading what="allowlist" /> : (list.data ?? []).length === 0 ? <div className="empty"><p>Belum ada domain. Tambahkan domain staging agar QA bisa menjalankan load test.</p></div> : (
          <table><thead><tr><th>Domain</th><th>Catatan</th><th>Ditambahkan</th><th /></tr></thead>
            <tbody>{list.data!.map((d: any) => (
              <tr key={d.id}><td className="mono">{d.domain}</td><td>{d.note ?? '–'}</td><td className="muted">{fmtDate(d.created_at)}</td>
                <td>{can('allowlist', 'edit') && <button className="sm danger" onClick={async () => { if (!confirm(`Hapus ${d.domain}?`)) return; const { error } = await sb.from('domain_allowlist').delete().eq('id', d.id); if (error) setMsg({ bad: true, text: error.message }); list.reload(); }}>Hapus</button>}</td></tr>
            ))}</tbody></table>
        )}
      </section>
    </main>
  );
}
