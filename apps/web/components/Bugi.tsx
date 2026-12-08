'use client';
import { useEffect, useRef, useState } from 'react';
import { Icon } from './icons';

// Bugi, robot kumbang penguji. Mata mengikuti kursor; melambai saat `wave` berubah.
export function Bugi({ wave }: { wave?: unknown }) {
  const ref = useRef<SVGSVGElement>(null);
  useEffect(() => {
    const move = (e: PointerEvent) => {
      const svg = ref.current;
      const r = svg?.getBoundingClientRect();
      if (!svg || !r?.width) return;
      const dx = e.clientX - (r.left + r.width * 0.48), dy = e.clientY - (r.top + r.height * 0.5);
      const d = Math.hypot(dx, dy) || 1, m = Math.min(4.5, d / 40);
      svg.querySelectorAll<SVGGElement>('.pupil').forEach((p) => (p.style.transform = `translate(${(dx / d) * m}px,${(dy / d) * m}px)`));
    };
    document.addEventListener('pointermove', move, { passive: true });
    return () => document.removeEventListener('pointermove', move);
  }, []);
  useEffect(() => {
    const svg = ref.current;
    if (!svg || wave === undefined) return;
    svg.classList.remove('wave');
    requestAnimationFrame(() => svg.classList.add('wave'));
  }, [wave]);
  return (
    <svg ref={ref} className="bugi" viewBox="-6 0 220 222" aria-hidden="true">
      <ellipse cx="100" cy="210" rx="60" ry="8" fill="var(--forest)" opacity=".18" />
      <g className="b-body">
        <path d="M82 52C76 32 64 24 52 22" stroke="var(--forest)" strokeWidth="5" fill="none" strokeLinecap="round" />
        <circle cx="50" cy="21" r="9" fill="var(--orange)" />
        <path d="M118 52C124 32 136 24 148 22" stroke="var(--forest)" strokeWidth="5" fill="none" strokeLinecap="round" />
        <circle cx="150" cy="21" r="9" fill="var(--orange)" />
        <rect x="64" y="176" width="22" height="28" rx="10" fill="var(--forest)" />
        <rect x="114" y="176" width="22" height="28" rx="10" fill="var(--forest)" />
        <path d="M34 132Q18 148 26 164" stroke="var(--forest)" strokeWidth="10" fill="none" strokeLinecap="round" />
        <circle cx="100" cy="120" r="76" fill="var(--leaf)" stroke="var(--forest)" strokeWidth="5" />
        <path d="M100 46V194" stroke="var(--forest)" strokeOpacity=".3" strokeWidth="3" />
        <path d="M44 92A72 72 0 0 1 94 50" stroke="var(--mint)" strokeWidth="7" fill="none" strokeLinecap="round" />
        <ellipse cx="100" cy="112" rx="54" ry="42" fill="var(--mint)" stroke="var(--forest)" strokeWidth="4" />
        <g className="b-eyes">
          <g className="pupil"><circle cx="80" cy="110" r="10.5" fill="var(--forest)" /><circle cx="83.5" cy="106" r="3.2" fill="var(--mint)" /></g>
          <g className="pupil"><circle cx="120" cy="110" r="10.5" fill="var(--forest)" /><circle cx="123.5" cy="106" r="3.2" fill="var(--mint)" /></g>
        </g>
        <ellipse cx="64" cy="128" rx="8" ry="5" fill="var(--orange)" opacity=".4" />
        <ellipse cx="136" cy="128" rx="8" ry="5" fill="var(--orange)" opacity=".4" />
        <path d="M90 132Q100 142 110 132" stroke="var(--forest)" strokeWidth="4" fill="none" strokeLinecap="round" />
        <g className="b-arm">
          <path d="M166 130Q186 114 184 94" stroke="var(--forest)" strokeWidth="10" fill="none" strokeLinecap="round" />
          <circle cx="186" cy="76" r="17" fill="var(--mint)" stroke="var(--orange)" strokeWidth="6" />
        </g>
      </g>
    </svg>
  );
}

// Dipanggil dari mana saja: bugiSay('Merekam.')
export const bugiSay = (text: string) => window.dispatchEvent(new CustomEvent('bugi', { detail: text }));

// Bugi pendamping di bawah browser recorder. Mode Fokus menyembunyikannya (disimpan di browser).
export function Buddy({ first }: { first: string }) {
  const [text, setText] = useState(first);
  const [hidden, setHidden] = useState<boolean | null>(null);
  const [n, setN] = useState(0);
  useEffect(() => setHidden(localStorage.getItem('qat_focus') === '1'), []);
  useEffect(() => {
    const on = (e: Event) => { setText((e as CustomEvent).detail); setN((x) => x + 1); };
    window.addEventListener('bugi', on);
    return () => window.removeEventListener('bugi', on);
  }, []);
  const focus = (v: boolean) => { localStorage.setItem('qat_focus', v ? '1' : '0'); setHidden(v); };
  if (hidden === null) return null;
  if (hidden) return <div className="buddy"><button className="btn ghost sm" onClick={() => focus(false)}>Tampilkan Bugi</button></div>;
  return (
    <div className="buddy">
      <div className="bugi-btn"><Bugi wave={n || undefined} /></div>
      <p className="bubble" role="status" aria-live="polite">{text}</p>
      <button className="ibtn focus-off" onClick={() => focus(true)} aria-label="Sembunyikan Bugi (Mode Fokus)" title="Mode Fokus"><Icon name="x" size={16} /></button>
    </div>
  );
}
