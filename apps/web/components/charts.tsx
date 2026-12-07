'use client';
import { useCallback, useRef, useState } from 'react';

const H = 200, L = 44, R = 12, T = 10, B = 26;

// Lebar SVG mengikuti kontainer agar teks sumbu tetap 11px di layar mana pun.
function useWidth() {
  const [w, setW] = useState(640);
  const ro = useRef<ResizeObserver | null>(null);
  const ref = useCallback((el: HTMLDivElement | null) => {
    ro.current?.disconnect();
    if (!el) return;
    ro.current = new ResizeObserver(([e]) => setW(Math.max(280, Math.round(e.contentRect.width))));
    ro.current.observe(el);
  }, []);
  return [ref, w] as const;
}

function niceMax(v: number) {
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  return [1, 2, 2.5, 5, 10].map((m) => m * p).find((m) => m >= v)!;
}

// Satu seri, satu sumbu. Crosshair + tooltip saat hover.
export function LineChart({ points, yFmt = (v) => String(Math.round(v)), xFmt = (v) => `${v}s`, label }: {
  points: { x: number; y: number | null }[]; yFmt?: (v: number) => string; xFmt?: (v: number) => string; label: string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const [ref, W] = useWidth();
  const valid = points.filter((p) => p.y != null) as { x: number; y: number }[];
  if (valid.length === 0) return <p className="muted">Belum ada data.</p>;
  const maxY = niceMax(Math.max(...valid.map((p) => p.y)));
  const minX = valid[0].x, maxX = Math.max(valid[valid.length - 1].x, minX + 1);
  const sx = (x: number) => L + ((x - minX) / (maxX - minX)) * (W - L - R);
  const sy = (y: number) => T + (1 - y / maxY) * (H - T - B);
  const d = valid.map((p, i) => `${i ? 'L' : 'M'}${sx(p.x).toFixed(1)},${sy(p.y).toFixed(1)}`).join('');
  const h = hover != null ? valid[hover] : null;
  return (
    <div className="chart" style={{ position: 'relative' }} ref={ref}>
      <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} role="img" aria-label={label}
        onMouseMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          const x = ((e.clientX - r.left) / r.width) * W;
          let best = 0;
          valid.forEach((p, i) => { if (Math.abs(sx(p.x) - x) < Math.abs(sx(valid[best].x) - x)) best = i; });
          setHover(best);
        }}
        onMouseLeave={() => setHover(null)}>
        {[0, 0.25, 0.5, 0.75, 1].map((f) => (
          <g key={f}>
            <line className="grid-line" x1={L} x2={W - R} y1={sy(maxY * f)} y2={sy(maxY * f)} />
            <text className="axis" x={L - 6} y={sy(maxY * f) + 4} textAnchor="end">{yFmt(maxY * f)}</text>
          </g>
        ))}
        {[0, 0.5, 1].map((f) => <text key={f} className="axis" x={sx(minX + (maxX - minX) * f)} y={H - 6} textAnchor={f === 0 ? 'start' : f === 1 ? 'end' : 'middle'}>{xFmt(Math.round(minX + (maxX - minX) * f))}</text>)}
        <path d={d} fill="none" stroke="var(--accent)" strokeWidth={2} strokeLinejoin="round" />
        {h && <>
          <line x1={sx(h.x)} x2={sx(h.x)} y1={T} y2={H - B} stroke="var(--muted)" strokeDasharray="3 3" />
          <circle cx={sx(h.x)} cy={sy(h.y)} r={4} fill="var(--accent)" stroke="var(--panel)" strokeWidth={2} />
        </>}
      </svg>
      {h && <div className="bubble" style={{ position: 'absolute', top: 0, left: `${(sx(h.x) / W) * 100}%`, transform: 'translateX(-50%)', pointerEvents: 'none', padding: '4px 8px', fontSize: 12.5, background: 'var(--panel)', border: '1px solid var(--line)', borderRadius: 4 }}>{xFmt(h.x)} · <strong>{yFmt(h.y)}</strong></div>}
    </div>
  );
}

// Batang bertumpuk lulus/gagal per hari. Warna status selalu disertai legenda berlabel.
export function PassFailBars({ days }: { days: { label: string; passed: number; failed: number; other: number }[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const [ref, W] = useWidth();
  const max = niceMax(Math.max(1, ...days.map((d) => d.passed + d.failed + d.other)));
  const bw = (W - L - R) / days.length;
  const sy = (v: number) => ((H - T - B) * v) / max;
  const h = hover != null ? days[hover] : null;
  return (
    <div className="chart stack" ref={ref}>
      <div className="legend"><span><i style={{ background: 'var(--pass)' }} />Lulus</span><span><i style={{ background: 'var(--fail)' }} />Gagal</span><span><i style={{ background: 'var(--skip)' }} />Lainnya</span>
        {h && <span style={{ marginLeft: 'auto', color: 'var(--text)' }}>{h.label}: {h.passed} lulus, {h.failed} gagal, {h.other} lainnya</span>}</div>
      <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} role="img" aria-label="Jumlah run lulus dan gagal per hari" onMouseLeave={() => setHover(null)}>
        {[0, 0.5, 1].map((f) => (
          <g key={f}>
            <line className="grid-line" x1={L} x2={W - R} y1={H - B - sy(max * f)} y2={H - B - sy(max * f)} />
            <text className="axis" x={L - 6} y={H - B - sy(max * f) + 4} textAnchor="end">{Math.round(max * f)}</text>
          </g>
        ))}
        {days.map((d, i) => {
          const x = L + i * bw + bw * 0.2, w = bw * 0.6;
          let y = H - B;
          const seg = (v: number, color: string) => {
            if (!v) return null;
            const hh = sy(v);
            y -= hh;
            return <rect key={color} x={x} y={y + 1} width={w} height={Math.max(hh - 2, 1)} rx={2} fill={color} />;
          };
          return (
            <g key={d.label} onMouseEnter={() => setHover(i)} opacity={hover == null || hover === i ? 1 : 0.55}>
              <rect x={L + i * bw} y={T} width={bw} height={H - T - B} fill="transparent" />
              {seg(d.passed, 'var(--pass)')}{seg(d.failed, 'var(--fail)')}{seg(d.other, 'var(--skip)')}
              {(i % Math.ceil(days.length / Math.max(1, Math.floor(W / 70))) === 0) && <text className="axis" x={x + w / 2} y={H - 8} textAnchor="middle">{d.label}</text>}
            </g>
          );
        })}
      </svg>
    </div>
  );
}
