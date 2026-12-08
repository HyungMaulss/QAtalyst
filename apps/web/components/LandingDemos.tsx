'use client';
import { useEffect, useRef, useState } from 'react';
import { withRecorder, formatLocator, stepLocator, LOCATOR_FORMATS } from '@qatalyst/core';
import { Bugi } from './Bugi';
import { Icon } from './icons';
import { copyText } from './ui';

type Loc = { kind: string; value: string; name?: string; score: number };
const F4 = ['pw', 'cy', 'sep', 'xp'] as const;
const label = (f: string) => (f === 'sep' ? 'Selenium' : (LOCATOR_FORMATS as Record<string, string>)[f]);

function CopyBtn({ text, small }: { text: string; small?: boolean }) {
  const [done, setDone] = useState(false);
  return (
    <button className={`copy${done ? ' done' : ''}`} style={small ? { minHeight: 34 } : undefined} onClick={() => { copyText(text); setDone(true); setTimeout(() => setDone(false), 1600); }}>
      <Icon name={done ? 'check' : 'copy'} size={15} />{done ? 'Tersalin' : 'Salin'}
    </button>
  );
}

// ---------- Hero: perekam contoh dengan langkah terskrip ----------
const DSTEPS: [string, Loc][] = [
  ['Isi Email', { kind: 'label', value: 'Email', score: 85 }],
  ['Isi Kata sandi', { kind: 'label', value: 'Kata sandi', score: 85 }],
  ['Klik Masuk', { kind: 'testid', value: 'login-submit', score: 100 }],
  ['Klik Lihat Flex Board', { kind: 'role', value: 'link', name: 'Lihat Flex Board', score: 90 }],
  ['Pilih Ukuran', { kind: 'label', value: 'Ukuran', score: 85 }],
  ['Klik Tambah ke keranjang', { kind: 'testid', value: 'add-to-cart', score: 100 }],
];
const TIPS = ['Tekan Lanjut, sisanya aku catat.', 'data-testid paling jarang berubah. Role dan nama tombol juga bagus.', 'Pause kalau mau pindah halaman tanpa dicatat.', 'Kata sandi tidak pernah aku simpan.', 'Belum masuk? Rekamanmu tetap aman di browser.'];

export function HeroDemo() {
  const [n, setN] = useState(2);
  const [st, setSt] = useState<'rec' | 'pause' | 'done'>('pause');
  const [say, setSay] = useState(TIPS[0]);
  const [tip, setTip] = useState(0);
  useEffect(() => {
    if (st !== 'rec') return;
    if (n >= DSTEPS.length) { setSt('done'); setSay('Selesai. Coba salin salah satu.'); return; }
    const id = setTimeout(() => setN(n + 1), 850);
    return () => clearTimeout(id);
  }, [st, n]);
  const start = () => { if (st === 'done') setN(0); setSt('rec'); setSay('Merekam. Lihat langkahnya muncul.'); };
  const nextTip = () => { const t = (tip + 1) % TIPS.length; setTip(t); setSay(TIPS[t]); };
  return (
    <div className="scene">
      <div className="demo" role="group" aria-label="Contoh recorder">
        <div className="demo-bar"><span className="demo-url"><Icon name="globe" size={15} />toko-salju.test/login</span></div>
        <div className="demo-ctl">
          <button className="start" onClick={start} disabled={st === 'rec'}><Icon name="play" size={15} />{st === 'done' ? 'Ulangi' : 'Lanjut'}</button>
          <button onClick={() => { setSt('pause'); setSay('Dijeda. Tekan Lanjut kalau sudah siap.'); }} disabled={st !== 'rec'}><Icon name="pause" size={15} />Pause</button>
          <button onClick={() => { setSt('done'); setSay('Selesai. Coba salin salah satu.'); }} disabled={st === 'done'}><Icon name="stop" size={15} />Stop</button>
          <span className={`pill${st === 'rec' ? ' rec' : ''}`}><i aria-hidden="true" />{{ rec: 'Merekam', pause: 'Dijeda', done: 'Selesai' }[st]}</span>
        </div>
        <ol aria-live="polite">
          {DSTEPS.slice(0, n).map(([a, l]) => {
            const t = formatLocator('pw', l)!;
            return <li key={a}><div><b>{a}</b><code>{t}</code></div><CopyBtn text={t} small /></li>;
          })}
        </ol>
      </div>
      <div className="side">
        <p className="bubble" aria-live="polite">{say}</p>
        <button className="bugi-wrap" onClick={nextTip} aria-label="Bugi, klik untuk tips berikutnya"><Bugi wave={tip || undefined} /></button>
      </div>
    </div>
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

// ---------- Daftar: ganti format, salin satu atau semua ----------
const LIST: { n: string; l: Loc }[] = [
  { n: 'Email', l: { kind: 'placeholder', value: 'nama@email.com', score: 80 } },
  { n: 'Kata sandi', l: { kind: 'placeholder', value: 'Kata sandi', score: 80 } },
  { n: 'Masuk', l: { kind: 'testid', value: 'login-submit', score: 100 } },
  { n: 'Keranjang', l: { kind: 'testid', value: 'cart-link', score: 100 } },
];
export function ListDemo() {
  const [f, setF] = useState<string>('pw');
  const all = LIST.map((x) => formatLocator(f, x.l)!);
  return (
    <div className="try">
      <h3>Ganti format, lalu salin</h3>
      <div className="seg" role="group" aria-label="Format locator">
        {F4.map((k) => <button key={k} aria-pressed={f === k} onClick={() => setF(k)}>{label(k)}</button>)}
      </div>
      <div className="locs">
        {LIST.map((x, i) => <div className="loc" key={x.n}><div><small>{x.n}</small><code>{all[i]}</code></div><CopyBtn text={all[i]} /></div>)}
      </div>
      <div><button className="btn dark sm" onClick={() => copyText(all.join('\n'), '4 locator tersalin.')}><Icon name="copy" />Salin semua</button></div>
    </div>
  );
}
