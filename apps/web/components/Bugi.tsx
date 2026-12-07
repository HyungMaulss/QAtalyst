'use client';
import { useEffect, useState } from 'react';

export type Mood = 'idle' | 'happy' | 'panic' | 'recording';

// Dipanggil dari halaman mana pun: bugi('happy', 'Test lulus!')
export function bugi(mood: Mood, text?: string, action?: { label: string; href: string }) {
  window.dispatchEvent(new CustomEvent('bugi', { detail: { mood, text, action } }));
}

const TIPS = [
  'Tambahkan data-testid di aplikasi agar locator tidak mudah patah.',
  'Tahan Alt lalu klik elemen saat merekam untuk membuat assertion.',
  'Script tanpa assertion bukan test. Minimal satu assertion per skenario.',
  'Password yang diketik saat merekam otomatis jadi variabel ${PASSWORD} di .env.',
  'Load test hanya bisa menyasar domain di allowlist. Minta Super Admin menambahkannya.',
  'Jalankan smoke test (1–2 VU) dulu sebelum load test besar.',
];

const FAQ = [
  ['Bagaimana mulai merekam?', 'Hubungkan Agent dulu (tombol di kanan atas berisi perintahnya), buka Web Recorder, buat rekaman, lalu klik Mulai Rekam. Chromium akan terbuka di laptop.'],
  ['Kenapa tombol Mulai Rekam nonaktif?', 'Agent belum tersambung. Lihat indikator Agent di header.'],
  ['Bagaimana membuat assertion?', 'Saat merekam: Alt + klik elemen. Setelah merekam: tombol "Tambah assertion" di panel langkah.'],
  ['Script Cypress memberi peringatan multi-tab?', 'Cypress tidak mendukung multi-tab. QAtalyst membuka link di tab yang sama dan menandai langkahnya di README.'],
  ['Hasil test dari CI bisa masuk?', 'Bisa. History > Import, atau kirim JUnit/Playwright JSON/k6 summary ke /api/ingest dengan ingest token project.'],
];

function Face({ mood }: { mood: Mood }) {
  const eyes = mood === 'panic' ? <><path d="M19 23l4 3M23 23l-4 3M33 23l4 3M37 23l-4 3" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></>
    : mood === 'happy' ? <><path d="M19 26q2-3 4 0M33 26q2-3 4 0" stroke="currentColor" strokeWidth="2" fill="none" strokeLinecap="round" /></>
      : <><circle cx="21" cy="25" r="2.2" fill="currentColor" /><circle cx="35" cy="25" r="2.2" fill="currentColor" /></>;
  const mouth = mood === 'panic' ? <ellipse cx="28" cy="34" rx="3" ry="2.5" fill="currentColor" /> : mood === 'happy' ? <path d="M23 32q5 5 10 0" stroke="currentColor" strokeWidth="2" fill="none" strokeLinecap="round" /> : <path d="M24 33h8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />;
  return (
    <svg width="48" height="48" viewBox="0 0 56 56" aria-hidden="true">
      {/* antena */}
      <path d="M22 11l-3-6M34 11l3-6" stroke="var(--muted)" strokeWidth="2" strokeLinecap="round" />
      <circle cx="19" cy="5" r="2" fill="var(--accent)" /><circle cx="37" cy="5" r="2" fill="var(--accent)" />
      {/* cangkang kumbang */}
      <ellipse cx="28" cy="29" rx="17" ry="18" fill="var(--panel-2)" stroke="var(--text)" strokeWidth="2" />
      <path d="M28 12v6" stroke="var(--text)" strokeWidth="2" />
      <rect x="14" y="18" width="28" height="20" rx="8" fill="var(--panel)" stroke="var(--text)" strokeWidth="1.5" />
      <g style={{ color: 'var(--text)' }}>{eyes}{mouth}</g>
      {mood === 'recording' && <circle cx="40" cy="15" r="3" fill="var(--fail)" />}
      {/* kaca pembesar */}
      <circle cx="46" cy="42" r="6" fill="none" stroke="var(--accent)" strokeWidth="2.5" />
      <path d="M41.5 46.5 37 51" stroke="var(--accent)" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

export function Bugi({ focus, onFocusChange }: { focus: boolean; onFocusChange: (v: boolean) => void }) {
  const [mood, setMood] = useState<Mood>('idle');
  const [bubble, setBubble] = useState<{ text: string; action?: { label: string; href: string } } | null>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    const on = (e: Event) => {
      const { mood, text, action } = (e as CustomEvent).detail;
      setMood(mood);
      if (text && !focus) setBubble({ text, action });
      clearTimeout(t);
      t = setTimeout(() => { setBubble(null); if (mood !== 'recording') setMood('idle'); }, action ? 12000 : 7000);
    };
    window.addEventListener('bugi', on);
    return () => { window.removeEventListener('bugi', on); clearTimeout(t); };
  }, [focus]);

  useEffect(() => {
    // DSH-05: sapaan + 1 tips, sekali per sesi browser.
    if (focus || sessionStorage.getItem('bugi-greeted')) return;
    sessionStorage.setItem('bugi-greeted', '1');
    const h = new Date().getHours();
    const salam = h < 11 ? 'Selamat pagi' : h < 15 ? 'Selamat siang' : h < 18 ? 'Selamat sore' : 'Selamat malam';
    bugi('happy', `${salam}! Tips: ${TIPS[new Date().getDate() % TIPS.length]}`);
  }, [focus]);

  return (
    <div className="bugi">
      {open && (
        <div className="bubble bugi-panel" role="dialog" aria-label="Tanya Bugi">
          <div className="row"><strong>Tanya Bugi</strong><span className="spacer" /><button className="ghost sm" onClick={() => setOpen(false)} aria-label="Tutup">Tutup</button></div>
          <div className="stack" style={{ marginTop: 8 }}>
            {FAQ.map(([q, a]) => <details key={q}><summary style={{ cursor: 'pointer', fontWeight: 550 }}>{q}</summary><p className="muted" style={{ marginTop: 4 }}>{a}</p></details>)}
            <div><strong>Pintasan</strong><p className="muted">Alt + klik saat merekam: assertion · Delete: hapus langkah terpilih · ↑/↓: pilih langkah</p></div>
            <label className="row"><input type="checkbox" checked={focus} onChange={(e) => onFocusChange(e.target.checked)} /> Mode Fokus (matikan animasi dan pop-up Bugi)</label>
          </div>
        </div>
      )}
      {bubble && !open && (
        <div className="bubble" role="status">
          <p>{bubble.text}</p>
          {bubble.action && <a className="btn sm" style={{ marginTop: 8 }} href={bubble.action.href}>{bubble.action.label}</a>}
        </div>
      )}
      <button className={`face ${focus ? '' : mood}`} onClick={() => { setOpen(!open); setBubble(null); }} aria-label="Bugi, asisten QAtalyst" aria-expanded={open}>
        <Face mood={focus ? 'idle' : mood} />
      </button>
    </div>
  );
}
