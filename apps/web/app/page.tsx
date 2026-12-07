import Link from 'next/link';
import { generateScript } from '@qatalyst/core';

// Contoh nyata: script ini dibuat oleh generator yang sama dengan tombol ekspor di Web Recorder.
const role = (value: string, name: string) => [{ kind: 'role', value, name, score: 90 }];
const SAMPLE = generateScript('playwright-ts', 'Login berhasil', [
  { type: 'goto', locators: [], sel: 0, value: 'https://staging.contoh.id/login', meta: {} },
  { type: 'fill', locators: role('textbox', 'Email'), sel: 0, value: 'qa@contoh.id', meta: {} },
  { type: 'fill', locators: role('textbox', 'Password'), sel: 0, value: '${PASSWORD}', meta: { masked: true } },
  { type: 'click', locators: role('button', 'Masuk'), sel: 0, value: null, meta: {} },
  { type: 'assertText', locators: role('heading', 'Dashboard'), sel: 0, value: 'Dashboard', meta: {} },
]).code;

const FEATURES = [
  ['Web Recorder', 'Klik dan ketik seperti biasa di Chromium. Setiap langkah tercatat dengan beberapa kandidat locator yang diberi skor kestabilan. Alt + klik membuat assertion.'],
  ['Ekspor script', 'Playwright TypeScript, Cypress JavaScript, atau Selenium Python. Unduh script, file locator, atau proyek lengkap beserta workflow GitHub Actions.'],
  ['Load test', 'Susun request sendiri atau import dari cURL, Postman, OpenAPI, dan HAR. Atur stage beban, pantau p95 dan RPS secara langsung, hentikan kapan saja.'],
  ['History & report', 'Hasil dari Agent, CI, dan file JUnit atau k6 tercatat per project, lengkap dengan screenshot langkah yang gagal dan tren pass rate.'],
  ['Akses terkontrol', 'Izin per menu dan per aksi untuk tiap role, ditegakkan di database. Load test hanya boleh ke domain yang terdaftar di allowlist.'],
];

const FLOW = [
  ['Hubungkan Agent', 'Jalankan QAtalyst Agent di laptop sekali. Agent menerima perintah dari web lalu menjalankan browser dan k6 di mesin Anda.'],
  ['Rekam', 'Buat rekaman, klik Mulai rekam, lalu pakai aplikasi seperti biasa. Langkah muncul langsung di web.'],
  ['Tinjau dan replay', 'Rapikan langkah, pilih locator yang paling stabil, lalu replay untuk memastikan skenario lulus.'],
  ['Ekspor atau jadwalkan', 'Ambil script untuk repo test, atau jalankan di CI dan kirim hasilnya kembali ke QAtalyst.'],
];

function Logo() {
  return <Link href="/" className="lp-logo"><img src="/logo.png" alt="" width={28} height={28} />QAtalyst</Link>;
}

export default function Home() {
  return (
    <div className="lp">
      <header className="lp-nav">
        <div className="lp-wrap">
          <Logo />
          <nav aria-label="Navigasi halaman" className="lp-links hide-sm"><a href="#fitur">Fitur</a><a href="#cara-kerja">Cara kerja</a></nav>
          <Link href="/login" className="btn primary">Masuk</Link>
        </div>
      </header>

      <main>
        <section className="lp-wrap lp-hero">
          <div>
            <h1>Rekam test sekali. Jalankan di framework mana pun.</h1>
            <p className="lp-lead">QAtalyst adalah platform QA automation internal tim. Rekam skenario web dari browser, ekspor ke Playwright, Cypress, atau Selenium, uji beban dengan k6, dan simpan semua hasil di satu tempat.</p>
            <div className="row" style={{ gap: 10 }}>
              <Link href="/login" className="btn primary lg">Masuk</Link>
              <a href="#cara-kerja" className="btn ghost lg">Lihat cara kerja</a>
            </div>
            <p className="muted lp-note">Hanya untuk anggota tim. Akun dibuat oleh admin.</p>
          </div>
          <figure className="lp-code">
            <figcaption><span className="mono">login.spec.ts</span><span className="muted">dihasilkan dari 5 langkah rekaman</span></figcaption>
            <pre className="code" tabIndex={0}>{SAMPLE}</pre>
          </figure>
        </section>

        <section id="fitur" className="lp-wrap lp-section">
          <h2>Yang dikerjakan QAtalyst</h2>
          <dl className="lp-features">
            {FEATURES.map(([t, d]) => <div key={t}><dt>{t}</dt><dd>{d}</dd></div>)}
          </dl>
        </section>

        <section id="cara-kerja" className="lp-wrap lp-section">
          <h2>Cara kerja</h2>
          <ol className="lp-flow">
            {FLOW.map(([t, d], i) => <li key={t}><span className="mono muted">{String(i + 1).padStart(2, '0')}</span><h3>{t}</h3><p className="muted">{d}</p></li>)}
          </ol>
        </section>

        <section className="lp-wrap lp-section">
          <div className="lp-cta">
            <div><h2>Sudah punya akun tim?</h2><p className="muted">Masuk dengan email kantor Anda untuk mulai merekam.</p></div>
            <Link href="/login" className="btn primary lg">Masuk</Link>
          </div>
        </section>
      </main>

      <footer className="lp-foot">
        <div className="lp-wrap">
          <Logo />
          <span className="muted">Platform QA automation internal.</span>
          <span className="spacer" />
          <a href="/playground/index.html">Playground</a>
          <Link href="/login">Masuk</Link>
        </div>
      </footer>
    </div>
  );
}
