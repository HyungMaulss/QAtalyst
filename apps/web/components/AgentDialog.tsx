'use client';
import { useState } from 'react';
import { Icon } from './icons';

function Cmd({ text }: { text: string }) {
  const [ok, setOk] = useState(false);
  return (
    <div className="cmd">
      <code>{text}</code>
      <button type="button" className="ghost sm" aria-label="Salin perintah" onClick={async () => { await navigator.clipboard.writeText(text); setOk(true); setTimeout(() => setOk(false), 1500); }}>
        <Icon name={ok ? 'check' : 'copy'} size={16} />{ok ? 'Tersalin' : 'Salin'}
      </button>
    </div>
  );
}

export const openAgentDialog = () => window.dispatchEvent(new Event('qa-agent'));

// Panduan menyambungkan Agent; perintah login sudah berisi URL dan anon key project (keduanya memang publik).
export function AgentDialog({ dialogRef, agent }: { dialogRef: React.RefObject<HTMLDialogElement | null>; agent: { online: boolean; version?: string; host?: string } }) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '<url supabase>';
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '<anon key>';
  return (
    <dialog ref={dialogRef} className="modal" aria-labelledby="agent-title" onClick={(e) => e.target === e.currentTarget && dialogRef.current?.close()}>
      <div className="modal-body stack">
        <div className="row"><h2 id="agent-title" style={{ margin: 0 }}>Hubungkan QAtalyst Agent</h2><span className="spacer" />
          <button className="ghost sm" onClick={() => dialogRef.current?.close()} aria-label="Tutup"><Icon name="x" size={16} /></button></div>
        <div className={`notice ${agent.online ? 'ok' : ''}`} role="status">
          {agent.online ? <>Tersambung: Agent v{agent.version} di <strong>{agent.host}</strong>. Anda siap merekam dan menjalankan test.</> : 'Belum tersambung. Halaman ini berubah otomatis begitu Agent berjalan.'}
        </div>
        <p className="muted">Agent menjalankan Chromium, replay, dan k6 di laptop Anda. Butuh Node.js 20.19+ dan <a href="https://grafana.com/docs/k6/latest/set-up/install-k6/" target="_blank" rel="noreferrer">k6</a> (untuk load test).</p>
        <ol className="steps-guide">
          <li><strong>Pasang sekali</strong>, dari folder repo QAtalyst:<Cmd text="npm install && npx playwright install chromium" /></li>
          <li><strong>Login sekali</strong> dengan akun QAtalyst Anda:<Cmd text={`npm run agent -- login --url ${url} --key ${key}`} /></li>
          <li><strong>Jalankan</strong> setiap mulai kerja, biarkan terminal terbuka:<Cmd text="npm run agent" /></li>
        </ol>
        <p className="muted">Nilai rahasia untuk replay (mis. <code>PASSWORD=...</code>) taruh di file <code>.env</code> di folder yang sama. File upload taruh di folder <code>fixtures/</code>.</p>
      </div>
    </dialog>
  );
}
