import Link from 'next/link';
import { InspectDemo } from '@/components/LandingDemos';
import { Bugi } from '@/components/Bugi';
import { Icon } from '@/components/icons';
import { Figure, Tilt } from '@/components/Motion';
import { PRESETS, totalDuration, maxVus, parseLoadText, formatDuration, LOCATOR_FORMATS } from '@qatalyst/core';
import './landing.css';

const LINKEDIN = 'https://www.linkedin.com/in/tegarmaulana/';

// Bentuk beban tiap preset, digambar dari PRESETS di packages/core dengan VU dasar 10 (angka yang sama dengan bawaan halaman Load test).
const LOAD_VUS = 10;
const LOADS = [
  { key: 'smoke', name: 'Smoke', use: 'memastikan skrip jalan sebelum beban sungguhan' },
  { key: 'load', name: 'Load', use: 'beban harian yang wajar' },
  { key: 'stress', name: 'Stress', use: 'mencari di titik mana layanan mulai melambat' },
  { key: 'spike', name: 'Spike', use: 'lonjakan mendadak, misalnya saat promo dibuka' },
  { key: 'soak', name: 'Soak', use: 'beban tetap berjam-jam untuk memancing kebocoran memori' },
].map((p) => ({ ...p, stages: PRESETS[p.key](LOAD_VUS) as { duration: number; target: number }[] }));
const mins = (s: number) => (s >= 3600 ? `${Math.round(s / 60)} menit` : s >= 60 ? `${Math.round(s / 6) / 10} menit`.replace('.', ',') : `${s} detik`);

// Garis VU terhadap waktu. Sumbu x dinormalkan per preset supaya bentuknya terbaca; durasi aslinya ditulis di sebelahnya.
function LoadShape({ stages }: { stages: { duration: number; target: number }[] }) {
  const T = totalDuration(stages) || 1, V = 50;
  let t = 0;
  const pts = ['0,40', ...stages.map((s) => { t += s.duration; return `${((t / T) * 120).toFixed(1)},${(40 - (s.target / V) * 36).toFixed(1)}`; })];
  return <svg className="ls" viewBox="0 0 120 42" aria-hidden="true" preserveAspectRatio="none"><path d="M0 40.5H120" className="ls-base" /><polyline points={pts.join(' ')} /></svg>;
}

const LADDER: { kind: string; score: number; shown?: string; code: string }[] = [
  { kind: 'data-testid', score: 100, code: 'page.getByTestId("login-submit")' },
  { kind: 'Role dan nama', score: 90, code: 'page.getByRole("button", { name: "Masuk", exact: true })' },
  { kind: 'Label form', score: 85, code: 'page.getByLabel("Email", { exact: true })' },
  { kind: 'Placeholder', score: 80, code: 'page.getByPlaceholder("nama@email.com", { exact: true })' },
  { kind: 'Teks', score: 70, code: 'page.getByText("Lupa kata sandi?", { exact: true })' },
  { kind: 'Atribut name / id', score: 65, shown: '65 / 60', code: 'page.locator("#email")' },
  { kind: 'Jalur CSS', score: 40, code: 'page.locator("form > button:nth-of-type(2)")' },
  { kind: 'XPath absolut', score: 20, code: 'page.locator("xpath=/html/body/div[2]/form/button")' },
];

const MOCK_STEPS = [
  { n: 1, act: 'Isi', el: 'Email', val: '“qa@tokosalju.test”', code: 'page.getByLabel("Email", { exact: true })', score: 85 },
  { n: 2, act: 'Isi', el: 'Kata sandi', secret: true, code: 'page.getByLabel("Kata sandi", { exact: true })', score: 85 },
  { n: 3, act: 'Klik', el: 'Masuk', code: 'page.getByTestId("login-submit")', score: 100 },
];

// Contoh rencana load test. Ringkasan di sebelahnya dibaca oleh parser yang sama dengan halaman Load test.
const PLAN = `POST https://staging.example.com/api/login
Content-Type: application/json
ambil token = data.token
{"email": "qa@example.com", "password": "{{env.PASSWORD}}"}

GET https://staging.example.com/api/orders
Authorization: Bearer {{token}}

20 user selama 2 menit
p95 < 500ms, gagal < 1%`;
const plan = parseLoadText(PLAN).cfg as { requests: { method: string; url: string; extract: Record<string, string> }[]; vus: number; stages: { duration: number; target: number }[]; thresholds: { p95?: number; errorRate?: number } };

// Panel recorder di hero: dibangun dari keluaran locator yang sebenarnya, bukan gambar.
function RecorderPanel() {
  return (
    <figure className="lp-shot">
      <div className="rec" data-slot="recorder" aria-hidden="true">
        <div className="rec-head">
          <span className="rec-src">Halaman latihan</span>
          <code className="rec-url">toko-salju.test/login</code>
          <span className="tag warn">Merekam <span className="mono">00:42</span></span>
        </div>
        <div className="rec-page">
          <b className="rp-title">Masuk ke Toko Salju</b>
          <span className="rp-lab">Email</span>
          <span className="rp-in">qa@tokosalju.test</span>
          <span className="rp-lab">Kata sandi</span>
          <span className="rp-in">••••••••••</span>
          <span className="rp-btn">Masuk</span>
          <code className="rp-tip">page.getByTestId(<wbr />&quot;login-submit&quot;)</code>
        </div>
        <div className="rec-trail">
          <p className="rt-head">Locator <span className="mono">3</span></p>
          <ol>
            {MOCK_STEPS.map((s) => (
              <li key={s.n} className={s.n === 3 ? 'now' : undefined}>
                <span className="rt-n mono">{s.n}</span>
                <div>
                  <p className="rt-act">{s.act} <span>{s.el}</span>{s.val && <em>{s.val}</em>}{s.secret && <span className="tag">rahasia</span>}</p>
                  <code>{s.code}</code>
                </div>
                <span className="rt-score mono">{s.score}</span>
              </li>
            ))}
          </ol>
        </div>
        <div className="rec-fmt">
          {Object.entries(LOCATOR_FORMATS).map(([k, v]) => <span key={k} className={k === 'pw' ? 'on' : undefined}>{v}</span>)}
        </div>
      </div>
      <figcaption>Recorder setelah tiga langkah di halaman latihan.</figcaption>
    </figure>
  );
}

export default function Home() {
  return (
    <main className="lp">
      <section className="lp-hero" aria-labelledby="hero-t">
        <div className="wrap">
          <div className="lp-hero-copy">
            <h1 id="hero-t">Klik elemennya, salin <span className="nw">locator-nya.</span></h1>
            <p className="lead">Setiap klik dan isian jadi locator Playwright, Cypress, Selenium, CSS, atau XPath.</p>
            <div className="lp-cta">
              <Link className="btn go" href="/recorder"><Icon name="rec" />Buka recorder</Link>
              <a className="btn ghost" href="#coba">Coba dulu di halaman ini</a>
            </div>
          </div>
          <Tilt><RecorderPanel /></Tilt>
        </div>
      </section>

      <section className="lp-try" id="coba" aria-labelledby="coba-t">
        <div className="wrap">
          <div data-slot="coba" className="lp-try-slot"><InspectDemo /></div>
          <div className="lp-try-copy">
            <h2 id="coba-t">Coba di form kecil ini</h2>
            <p>Form ini memakai mesin yang sama dengan recorder. Klik Email, Masuk, atau Lupa kata sandi.</p>
            <p>Tombol Masuk punya <code>data-testid</code>. Tautan di sebelahnya tidak, jadi hasilnya jatuh ke role dan nama.</p>
          </div>
        </div>
      </section>

      <section className="lp-ladder" aria-labelledby="urutan-t">
        <div className="wrap">
          <div className="lp-ladder-head">
            <h2 id="urutan-t">Kenapa getByTestId, bukan XPath panjang</h2>
            <div className="lp-reading">
              <p className="rd-val mono"><s aria-label="sebelumnya 90">90</s><b>35</b></p>
              <p><span className="tag warn">tidak unik</span> Cocok dengan lebih dari satu elemen: skor turun ke 35, teks ke 25.</p>
            </div>
          </div>
          <table className="lp-rungs">
            <caption>Skor tertinggi tampil duluan; sisanya bisa dipilih dari dropdown.</caption>
            <thead><tr><th scope="col">Calon</th><th scope="col">Skor</th><th scope="col">Playwright</th></tr></thead>
            <tbody>
              {LADDER.map((r) => (
                <tr key={r.kind}>
                  <th scope="row">{r.kind}</th>
                  <td className="r-score"><span className="mono">{r.shown ?? r.score}</span><i aria-hidden="true" className={r.score >= 80 ? 'hi' : r.score >= 60 ? 'mid' : r.score >= 40 ? 'lo' : 'bad'} style={{ transform: `scaleX(${r.score / 100})` }} /></td>
                  <td><code>{r.code}</code></td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="note lp-ladder-foot">Label atau placeholder kembar dan ID otomatis seperti <code>react-123</code> dilewati. <code>data-test</code>, <code>data-qa</code>, <code>data-cy</code>: skor 95.</p>
        </div>
      </section>

      <section className="lp-src" aria-labelledby="sumber-t">
        <div className="wrap">
          <div className="lp-fig-head">
            <h2 id="sumber-t">Halaman yang bisa direkam</h2>
            <Figure name="exploded" className="lp-fig" label="Jendela aplikasi yang terbuka per lapisan, seperti elemen halaman yang bisa dipilih" />
          </div>
          <dl>
            <div>
              <dt><span className="src-ico" aria-hidden="true"><Icon name="screen" /></span>Halaman latihan <span className="tag">Tanpa akun</span></dt>
              <dd>Toko Salju: login, katalog, ukuran, keranjang, pembayaran. Tombolnya memakai <code>data-testid</code>, contoh locator ideal.</dd>
            </div>
            <div>
              <dt><span className="src-ico" aria-hidden="true"><Icon name="globe" /></span>Situs lain lewat URL <span className="tag warn">Perlu akun</span></dt>
              <dd>Ketik alamatnya, misalnya staging timmu. Diambil lewat server QAtalyst, tanpa ekstensi. Login ikut terekam.</dd>
            </div>
            <div>
              <dt><span className="src-ico" aria-hidden="true"><Icon name="folder" /></span>Impor proyek <span className="tag">Tanpa akun</span></dt>
              <dd>ZIP build statis berisi <code>index.html</code>, maksimal 20 MB, atau sesi .json. Dibaca di browser, tidak diunggah.</dd>
            </div>
          </dl>
        </div>
      </section>

      <section className="lp-secret" aria-labelledby="catat-t">
        <div className="wrap">
          <h2 id="catat-t">Kata sandi tidak ikut tercatat.</h2>
          <div className="lp-secret-body">
            <p>Isian password, dan kolom yang name atau id-nya memuat pass, token, secret, otp, atau pin, disimpan sebagai variabel.</p>
            <Figure name="padlock" className="lp-fig lp-fig-s" label="Gembok yang terbuka saat kursor mendekat" />
          </div>
          <figure className="lp-code" data-slot="rahasia" aria-label="Langkah kata sandi di daftar locator dan baris aksinya di Playwright">
            <div className="lc-row"><span className="rt-n mono">2</span><p className="rt-act">Isi <span>Kata sandi</span><span className="tag">rahasia</span></p><span className="rt-score mono">85</span></div>
            <pre><code>{'await page.getByLabel("Kata sandi", { exact: true })\n  .fill(process.env.PASSWORD ?? \'\');'}</code></pre>
            <figcaption>Baris aksinya di Playwright</figcaption>
          </figure>
        </div>
      </section>

      <section className="lp-notes" aria-labelledby="alat-t">
        <div className="wrap">
          <h2 id="alat-t">Saat merekam dan sesudahnya</h2>
          <dl className="lp-rows">
            <div><span className="tool-ico" aria-hidden="true"><Icon name="check" /></span><dt><kbd>Alt</kbd> + klik</dt><dd>Membuat assertion: Pastikan teks atau Pastikan nilai.</dd></div>
            <div><span className="tool-ico" aria-hidden="true"><Icon name="pause" /></span><dt>Pause</dt><dd><kbd>Alt</kbd><kbd>Shift</kbd><kbd>R</kbd> mulai, <kbd>P</kbd> jeda, <kbd>S</kbd> selesai.</dd></div>
            <div><span className="tool-ico" aria-hidden="true"><Icon name="play" /></span><dt>Jalankan</dt><dd>Setelah Stop, putar ulang langkahnya. Yang gagal diberi alasan.</dd></div>
            <div><span className="tool-ico" aria-hidden="true"><Icon name="down" /></span><dt>Tab baru dan unduhan</dt><dd>Ikut tercatat; Playwright bisa memeriksa nama file.</dd></div>
            <div><span className="tool-ico" aria-hidden="true"><Icon name="file" /></span><dt>Ekspor</dt><dd>Page object dengan nama elemen pilihanmu, JSON, CSV, atau sesi .json.</dd></div>
            <div><span className="tool-ico" aria-hidden="true"><Icon name="save" /></span><dt>Tersimpan</dt><dd>Tanpa akun, draf terakhir di browser ini. Dengan akun, sesi terbuka di perangkat lain. Akun dibuat admin.</dd></div>
          </dl>
        </div>
      </section>

      <section className="lp-load" aria-labelledby="beban-t">
        <div className="wrap">
          <div className="lp-load-copy">
            <h2 id="beban-t">Load test tanpa menulis skrip k6</h2>
            <p>Tulis rencananya seperti catatan, atau impor request dari cURL, Postman, OpenAPI, atau HAR. Form lengkapnya tetap ada.</p>
            <p>Dengan akun, Jalankan menampilkan hasil per detik di terminal, lalu laporan: grafik p95, request per detik, rincian per request.</p>
            <dl className="lp-limits">
              <div><dt>VU</dt><dd className="mono">50</dd></div>
              <div><dt>menit</dt><dd className="mono">2</dd></div>
            </dl>
            <p className="note">Batas run dari server. Untuk beban lebih besar, unduh skrip k6 atau JMeter.</p>
            <Link className="btn" href="/load">Buka load test</Link>
          </div>
          <figure className="plan" data-slot="plan" aria-label="Contoh rencana load test dan yang terbaca darinya">
            <pre className="plan-text"><code>{PLAN}</code></pre>
            <div className="plan-read">
              <p className="plan-h">Yang terbaca</p>
              <ol>
                {plan.requests.map((r) => (
                  <li key={r.url}><span className="tag">{r.method}</span><code>{r.url.replace('https://staging.example.com', '')}</code>{Object.keys(r.extract).length > 0 && <small>ambil {Object.keys(r.extract).join(', ')}</small>}</li>
                ))}
              </ol>
              <dl>
                <dt>Beban</dt><dd className="mono">{plan.vus} VU, {formatDuration(totalDuration(plan.stages))}</dd>
                <dt>Batas lulus</dt><dd className="mono">p95 &lt; {plan.thresholds.p95} ms, gagal &lt; {plan.thresholds.errorRate}%</dd>
                <dt>Rahasia</dt><dd className="mono">{'{{env.PASSWORD}}'}</dd>
              </dl>
              <p className="note">Token dari respons login diteruskan ke request berikutnya. Rahasia baru diisi saat skrip jalan, jadi tidak tersimpan di file.</p>
            </div>
          </figure>
        </div>
      </section>

      <section className="lp-presets" aria-labelledby="pola-t">
        <div className="wrap">
          <div className="lp-fig-head">
            <h2 id="pola-t">Lima pola bawaan</h2>
            <Figure name="slow" className="lp-fig" label="Peti di atas sabuk berjalan melewati gerbang; arahkan kursor untuk memperlambat" />
          </div>
          <table className="lp-pola">
            <caption>Digambar dengan VU dasar {LOAD_VUS}</caption>
            <thead><tr><th scope="col"><span className="sr-only">Bentuk</span></th><th scope="col">Pola</th><th scope="col">Durasi dan puncak</th><th scope="col">Untuk</th></tr></thead>
            <tbody>
              {LOADS.map((p) => (
                <tr key={p.key}>
                  <td><LoadShape stages={p.stages} /></td>
                  <th scope="row">{p.name}</th>
                  <td className="mono">{mins(totalDuration(p.stages))}, puncak {maxVus(p.stages)} VU</td>
                  <td>{p.use[0].toUpperCase() + p.use.slice(1)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <footer className="lp-end">
        <div className="wrap">
          <div className="lp-end-main">
            <div className="lp-end-bugi"><Bugi /></div>
            <h2>Halaman latihan sudah siap di recorder. Tinggal tekan Rekam.</h2>
            <Link className="btn go" href="/recorder"><Icon name="rec" />Buka recorder</Link>
          </div>
          <div className="lp-foot">
            <span>© {new Date().getFullYear()} Tegar Maulana</span>
            <nav aria-label="Tautan bawah">
              <Link href="/recorder">Recorder</Link><Link href="/load">Load test</Link><Link href="/login">Masuk</Link>
              <a href={LINKEDIN} target="_blank" rel="noopener noreferrer">LinkedIn<span className="sr-only"> Tegar Maulana (tab baru)</span></a>
            </nav>
          </div>
        </div>
      </footer>
    </main>
  );
}
