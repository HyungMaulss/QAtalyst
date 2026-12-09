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
    <button className={`copy${done ? ' done' : ''}`} onClick={() => { copyText(text); setDone(true); setTimeout(() => setDone(false), 1600); }}>
      <Icon name={done ? 'check' : 'copy'} size={15} />{done ? 'Tersalin' : 'Salin'}
    </button>
  );
}

// ---------- Inspect: klik elemen di form contoh, lihat locator-nya (engine yang sama dengan recorder) ----------
const MINI = `<!DOCTYPE html><html><head><style>
body{margin:0;padding:16px;font:15px/1.5 system-ui,sans-serif;color:#083209;background:color-mix(in srgb,#A6E3A8 32%,#EFFBEA)}
label{display:block;font-weight:650;font-size:14px;margin-bottom:6px}
input{width:100%;box-sizing:border-box;font:inherit;min-height:42px;border:1.5px solid color-mix(in srgb,#083209 58%,#EFFBEA);border-radius:10px;padding:0 12px;background:#EFFBEA;color:#083209}
.row{display:flex;flex-wrap:wrap;gap:14px;align-items:center;margin-top:12px}
button{min-height:42px;padding:0 18px;border:0;border-radius:10px;background:#083209;color:#EFFBEA;font:inherit;font-weight:700;cursor:pointer}
a{color:#083209;font-weight:650;font-size:14px}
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
    window.addEventListener('message', on);
    return () => window.removeEventListener('message', on);
  }, []);
  return (
    <div className="try">
      <h3>Klik elemen di form ini</h3>
      {doc && <iframe ref={ref} title="Form contoh untuk dicoba" sandbox="allow-scripts" srcDoc={doc} />}
      <p className="note">Dipilih: <strong>{pick.name}</strong></p>
      <div className="locs">
        {F4.map((f) => {
          const t = stepLocator(f, pick)?.text ?? '';
          return <div className="loc" key={f}><div><small>{label(f)}</small><code>{t}</code></div><CopyBtn text={t} /></div>;
        })}
      </div>
    </div>
  );
}
