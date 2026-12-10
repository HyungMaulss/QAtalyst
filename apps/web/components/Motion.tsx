'use client';
import { useRef } from 'react';
import { Drawer, Exploded, Loupe, Padlock, Plot, Slow } from '@lucasmarkes/hairline/react';

// Figur garis isometrik dari @lucasmarkes/hairline yang menjawab kursor. Warnanya dari token lewat .hl di globals.css.
const FIGURES = { drawer: Drawer, exploded: Exploded, loupe: Loupe, padlock: Padlock, plot: Plot, slow: Slow };

export function Figure({ name, label, className = '', intensity = 0.6, play = true }: { name: keyof typeof FIGURES; label: string; className?: string; intensity?: number; play?: boolean }) {
  const F = FIGURES[name];
  return <F className={`hl ${className}`} theme="light" intensity={intensity} play={play} aria-label={label} />;
}

// Panel yang miring sedikit mengikuti kursor. Hanya transform; reduced motion mematikannya di CSS.
export function Tilt({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  const el = useRef<HTMLDivElement>(null);
  const move = (e: React.PointerEvent) => {
    if (e.pointerType !== 'mouse' || !el.current) return;
    const r = el.current.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
    el.current.style.setProperty('--ry', `${(x * 6).toFixed(2)}deg`);
    el.current.style.setProperty('--rx', `${(-y * 5).toFixed(2)}deg`);
  };
  const leave = () => { el.current?.style.setProperty('--ry', '0deg'); el.current?.style.setProperty('--rx', '0deg'); };
  return <div ref={el} className={`tilt ${className}`} onPointerMove={move} onPointerLeave={leave}>{children}</div>;
}
