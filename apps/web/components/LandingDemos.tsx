'use client';
import { useEffect, useRef, useState } from 'react';
import { withRecorder, stepLocator, LOCATOR_FORMATS } from '@qatalyst/core';
import { Icon } from './icons';
import { copyText } from './ui';

type Loc = { kind: string; value: string; name?: string; score: number };
const F4 = ['pw', 'cy', 'sep', 'xp'] as const;
const label = (f: string) => (f === 'sep' ? 'Selenium' : (LOCATOR_FORMATS as Record<string, string>)[f]);

function CopyBtn({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return (
    <button type="button" className={`copy${done ? ' done' : ''}`} onClick={() => { copyText(text); setDone(true); setTimeout(() => setDone(false), 1600); }}>
      <Icon name={done ? 'check' : 'copy'} size={15} />{done ? 'Tersalin' : 'Salin'}
    </button>
  );
}

// ---------- Inspect: klik elemen di form contoh, lihat locator-nya (engine yang sama dengan recorder) ----------
// Warna di sini literal karena iframe srcdoc tidak membaca token halaman; nilainya sama dengan tokens.css (paper-2, ink, rule-field, accent).
const MINI = `<!DOCTYPE html><html><head><style>
body{margin:0;padding:20px;font:15px/1.5 system-ui,sans-serif;color:oklch(26% 0.05 155);background:oklch(99.7% 0.006 100)}
label{display:block;font-weight:600;font-size:14px;margin-bottom:6px}
input{width:100%;box-sizing:border-box;font:inherit;min-height:42px;border:1px solid oklch(60% 0.04 150);border-radius:12px;padding:0 12px;background:oklch(96.2% 0.02 100);color:inherit}
.row{display:flex;flex-wrap:wrap;gap:14px;align-items:center;margin-top:12px}
button{min-height:42px;padding:0 18px;border:0;border-radius:12px;background:oklch(71% 0.19 45);color:oklch(26% 0.05 155);font:inherit;font-weight:700;cursor:pointer}
a{color:inherit;font-size:14px}
:focus-visible{outline:2px solid oklch(50% 0.17 255);outline-offset:2px}
</style></head><body><label for="email">Email</label><input id="email" type="email" placeholder="nama@email.com">
<div class="row"><button data-testid="login-submit">Masuk</button><a href="#lupa">Lupa kata sandi?</a></div></body></html>`;

export function InspectDemo() {
  const ref = useRef<HTMLIFrameElement>(null);
  const [doc, setDoc] = useState('');
  const [pick, setPick] = useState<{ name: string; locators: Loc[] }>({ name: 'Masuk', locators: [{ kind: 'testid', value: 'login-submit', score: 100 }] });
  useEffect(() => {
    setDoc(withRecorder(MINI));
    const on = (e: MessageEvent) => {
      if (e.source !== ref.current?.contentWindow || e.data?.qat !== true) return;
      if (e.data.type === 'ready') ref.current!.contentWindow!.postMessage({ qat: true, type: 'mode', mode: 'inspect' }, '*');
      if (e.data.type === 'inspect') setPick({ name: e.data.name, locators: e.data.locators });
    };
    // Fokus di dalam iframe tidak terlihat dari halaman ini, jadi bingkainya diberi tanda sendiri.
    const mark = (on: boolean) => ref.current?.parentElement?.classList.toggle('in', on);
    const blur = () => setTimeout(() => mark(document.activeElement === ref.current));
    const focus = () => mark(false);
    window.addEventListener('message', on);
    window.addEventListener('blur', blur);
    window.addEventListener('focus', focus);
    return () => { window.removeEventListener('message', on); window.removeEventListener('blur', blur); window.removeEventListener('focus', focus); };
  }, []);
  return (
    <div className="try">
      <div className="try-head">
        <h3>Klik elemen di form ini</h3>
        <p className="note" aria-live="polite">Dipilih: <strong>{pick.name}</strong></p>
      </div>
      <div className="try-page">{doc && <iframe ref={ref} title="Form contoh untuk dicoba" sandbox="allow-scripts" srcDoc={doc} />}</div>
      <div className="locs">
        {F4.map((f) => {
          const t = stepLocator(f, pick)?.text ?? '';
          return <div className="loc" key={f}><div><small>{label(f)}</small><code>{t}</code></div><CopyBtn text={t} /></div>;
        })}
      </div>
    </div>
  );
}
