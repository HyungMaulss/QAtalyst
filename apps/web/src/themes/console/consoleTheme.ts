// QAtalyst Taman: nilai sama dengan app/tokens.css. Terang dan ceria.
// Oranye = aksi orang (Rekam, tombol utama); biru = hasil alat ukur. Slug tetap "console" agar registrasi Astryx tidak berubah.
import {defineTheme} from '@astryxdesign/core/theme';
import {neutralTheme} from '@astryxdesign/theme-neutral';

const paper = 'oklch(98.6% 0.014 100)', paper2 = 'oklch(99.7% 0.006 100)', paper3 = 'oklch(96.2% 0.02 100)';
const ink = 'oklch(26% 0.05 155)', ink2 = 'oklch(37% 0.045 155)', muted = 'oklch(48% 0.035 155)';
const rule = 'oklch(90.5% 0.025 120)', rule2 = 'oklch(83% 0.03 130)', ruleField = 'oklch(60% 0.04 150)';
const amber = 'oklch(71% 0.19 45)', amberInk = ink, amberSoft = 'oklch(94% 0.05 55)', amberText = 'oklch(51% 0.17 40)';
const cool = 'oklch(50% 0.17 255)', coolSoft = 'oklch(94.5% 0.035 255)';
const ok = 'oklch(50% 0.13 150)', okSoft = 'oklch(94% 0.06 150)', bad = 'oklch(52% 0.2 25)', badSoft = 'oklch(94.5% 0.04 25)';

export const consoleTheme = defineTheme({
  name: 'console',
  extends: neutralTheme,
  typography: {
    scale: {base: 16, ratio: 1.2},
    body: {family: 'var(--font-jakarta)', fallbacks: 'ui-sans-serif, system-ui, sans-serif'},
    heading: {family: 'var(--font-jakarta)', fallbacks: 'ui-sans-serif, system-ui, sans-serif', weight: 'bold', weights: {1: '800', 2: 'bold'}},
    code: {family: 'var(--font-plex)', fallbacks: 'ui-monospace, monospace'},
  },
  radius: {base: 8, multiplier: 1.5},
  motion: {tempo: 1, character: 'expressive'},
  tokens: {
    '--color-background-body': paper,
    '--color-background-surface': paper2,
    '--color-background-card': paper2,
    '--color-background-popover': paper2,
    '--color-background-muted': paper3,
    '--color-background-inverted': ink,
    '--color-text-primary': ink,
    '--color-text-secondary': muted,
    '--color-text-accent': amberText,
    '--color-icon-primary': ink2,
    '--color-icon-secondary': muted,
    '--color-icon-accent': amberText,
    '--color-border': rule,
    '--color-border-emphasized': rule2,
    '--color-border-control': ruleField,
    '--color-accent': amber,
    '--color-on-accent': amberInk,
    '--color-accent-muted': amberSoft,
    '--color-info': cool,
    '--color-info-muted': coolSoft,
    '--color-text-info': cool,
    '--color-success': ok,
    '--color-success-muted': okSoft,
    '--color-text-success': ok,
    '--color-error': bad,
    '--color-error-muted': badSoft,
    '--color-text-error': bad,
    '--color-skeleton': rule,
    '--color-track': rule,
    '--focus-outline-color': cool,
    '--shadow-low': '0 1px 2px oklch(26% 0.05 155 / 0.06), 0 4px 14px oklch(26% 0.05 155 / 0.06)',
    '--shadow-med': '0 2px 4px oklch(26% 0.05 155 / 0.08), 0 12px 28px oklch(26% 0.05 155 / 0.12)',
    '--shadow-high': '0 16px 40px oklch(26% 0.05 155 / 0.18)',
  },
});
