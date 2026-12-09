import Link from 'next/link';
import { InspectDemo } from '@/components/LandingDemos';
import { Bugi } from '@/components/Bugi';
import { Icon } from '@/components/icons';
import './landing.css';

// Urutan dan skor diambil dari packages/core/src/recorder.js (fungsi locators dan cssPath). Ubah di sini kalau di sana berubah.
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

function Meter({ score }: { score: number }) {
  return <span className={`lp-meter${score < 50 ? ' weak' : ''}`} aria-hidden="true"><i style={{ width: `${score}%` }} /></span>;
}

function RecorderMock() {
  return (
    <figure className="mock">
      <div className="m-browser" aria-hidden="true">
        <div className="m-bar">
          <Icon name="back" size={16} />
          <Icon name="reload" size={16} />
          <span className="m-addr"><Icon name="lock" size={13} />toko-salju.test/login</span>
          <span className="m-time"><i />00:42</span>
        </div>
        <div className="m-view">
          <div className="m-form">
            <b className="m-title">Masuk ke Toko Salju</b>
            <span className="m-lab">Email</span>
            <span className="m-in">qa@tokosalju.test</span>
            <span className="m-lab">Kata sandi</span>
            <span className="m-in">••••••••••</span>
            <span className="m-btn">Masuk</span>
          </div>
          <span className="m-hover">Masuk · page.getByTestId(&quot;login-submit&quot;)</span>
        </div>
      </div>
      <div className="m-panel" aria-hidden="true">
        <div className="m-ph"><b>Locator <span>3</span></b><span className="m-fmt">Playwright</span></div>
        <ol>
          {MOCK_STEPS.map((s) => (
            <li key={s.n}>
              <span className="m-n">{s.n}</span>
              <div>
                <p className="m-h">{s.act} <span>{s.el}</span>{s.val && <em>{s.val}</em>}{s.secret && <span className="tag">rahasia</span>}</p>
                <code>{s.code}</code>
                <span className="m-score"><Meter score={s.score} />{s.score}</span>
              </div>
            </li>
          ))}
        </ol>
      </div>
      <figcaption>Gambaran recorder setelah tiga langkah di halaman latihan. Tombol Masuk punya data-testid, jadi itu yang dipakai.</figcaption>
    </figure>
  );
}

export default function Home() {
  return (
    <main className="lp">
      <section className="lp-hero">
        <div className="wrap">
          <div className="lp-hero-copy">
            <h1>Klik elemennya, salin locator-nya.</h1>
            <p className="lp-lead">Buka halaman di recorder, tekan Rekam, lalu pakai halamannya seperti biasa. Setiap klik dan isian jadi satu baris locator untuk Playwright, Cypress, Selenium Java, Selenium Python, CSS, atau XPath.</p>
            <div className="lp-cta">
              <Link className="btn go" href="/recorder"><Icon name="rec" />Buka recorder</Link>
              <a className="btn ghost" href="#coba">Coba dulu di halaman ini</a>
            </div>
            <p className="note">Halaman latihan dan impor proyek bisa dipakai tanpa akun dan tanpa ekstensi browser.</p>
          </div>
          <RecorderMock />
        </div>
      </section>

      <section className="lp-ladder" aria-labelledby="urutan-t">
        <div className="wrap">
          <div className="lp-ladder-intro">
            <h2 id="urutan-t">Kenapa yang keluar getByTestId, bukan XPath panjang</h2>
            <p>Untuk setiap elemen yang kamu klik, recorder mengumpulkan beberapa calon locator dan memberi skor. Yang skornya paling tinggi tampil duluan. Calon lain tetap bisa dipilih dari dropdown di langkah itu.</p>
            <p className="note">Calon yang cocok dengan lebih dari satu elemen turun ke skor 35 (teks: 25) dan langkahnya ditandai <span className="tag warn">tidak unik</span>. Label dan placeholder yang kembar tidak dipakai. ID yang kelihatan dibuat otomatis, seperti <code>react-123</code>, dilewati. Atribut <code>data-test</code>, <code>data-qa</code>, dan <code>data-cy</code> juga dikenali, dengan skor 95.</p>
          </div>
          <ol className="lp-rungs">
            {LADDER.map((r) => (
              <li key={r.kind}>
                <span className="r-kind">{r.kind}</span>
                <span className="r-score"><Meter score={r.score} /><span><span className="sr-only">skor </span>{r.shown ?? r.score}</span></span>
                <code>{r.code}</code>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="lp-try" id="coba" aria-labelledby="coba-t">
        <div className="wrap">
          <div className="lp-try-copy">
            <h2 id="coba-t">Coba di form kecil ini</h2>
            <p>Form contoh ini memakai mesin yang sama dengan recorder. Klik kolom Email, tombol Masuk, atau tautan Lupa kata sandi, lalu lihat locator yang keluar untuk empat format.</p>
            <p>Tombol Masuk punya <code>data-testid</code>. Tautan di sebelahnya tidak, jadi hasilnya jatuh ke role dan nama.</p>
          </div>
          <InspectDemo />
        </div>
      </section>

      <section className="lp-src" aria-labelledby="sumber-t">
        <div className="wrap">
          <h2 id="sumber-t">Halaman yang bisa direkam</h2>
          <dl>
            <div>
              <dt>Halaman latihan <span className="tag">Tanpa akun</span></dt>
              <dd>Toko Salju, toko contoh dengan form login, katalog, pilihan ukuran, keranjang, dan pembayaran. Tombol utamanya memakai <code>data-testid</code>, jadi kamu bisa melihat seperti apa locator yang ideal sebelum merekam aplikasimu sendiri.</dd>
            </div>
            <div className="hl">
              <dt>Situs lain lewat URL <span className="tag warn">Perlu akun</span></dt>
              <dd>Ketik alamatnya, misalnya staging timmu. Halaman diambil lewat server QAtalyst lalu recorder dipasang di dalamnya, jadi tidak perlu ekstensi. Login di situs itu juga ikut terekam.</dd>
            </div>
            <div>
              <dt>Impor proyek <span className="tag">Tanpa akun</span></dt>
              <dd>Build web statis dalam ZIP (berisi <code>index.html</code>, maksimal 20 MB) atau file sesi QAtalyst (.json) dari rekaman sebelumnya. File dibaca di browser dan tidak diunggah.</dd>
            </div>
          </dl>
        </div>
      </section>

      <section className="lp-notes" aria-labelledby="catat-t">
        <div className="wrap">
          <div className="lp-secret">
            <h2 id="catat-t">Kata sandi tidak ikut tercatat.</h2>
            <p>Isian bertipe password, dan kolom yang name atau id-nya mengandung pass, token, secret, otp, atau pin, disimpan sebagai variabel. Di daftar locator nilainya diganti label <span className="tag">rahasia</span>. Baris aksinya di Playwright jadi seperti ini:</p>
            <pre><code>{'await page.getByLabel("Kata sandi", { exact: true })\n  .fill(process.env.PASSWORD ?? \'\');'}</code></pre>
          </div>
          <ul className="lp-small">
            <li><kbd>Alt</kbd> + klik pada teks membuat assertion, bukan klik. Hasilnya langkah seperti Pastikan teks atau Pastikan nilai.</li>
            <li>Ada bagian yang tidak perlu dicatat? Tekan Pause. Pintasannya <kbd>Alt</kbd><kbd>Shift</kbd><kbd>R</kbd> untuk mulai, <kbd>P</kbd> untuk jeda, <kbd>S</kbd> untuk selesai.</li>
            <li>Nama elemen bisa diganti langsung di daftar. Nama itu yang dipakai saat kamu menyalin page object.</li>
            <li>Ekspor sebagai page object, JSON, atau CSV. Sesi lengkap bisa diunduh sebagai .json dan diimpor lagi nanti.</li>
            <li>Tanpa akun, draf terakhir tetap tersimpan di browser ini. Dengan akun, sesi masuk ke menu Tersimpan dan bisa dibuka dari perangkat lain. Akun dibuat oleh admin.</li>
          </ul>
        </div>
      </section>

      <footer className="lp-end">
        <div className="wrap">
          <div className="lp-end-bugi"><Bugi /></div>
          <div className="lp-end-main">
            <h2>Halaman latihan sudah siap di recorder. Tinggal tekan Rekam.</h2>
            <Link className="btn go" href="/recorder"><Icon name="rec" />Buka recorder</Link>
          </div>
          <div className="lp-end-plan">
            <h3>Direncanakan, belum tersedia</h3>
            <ul>
              <li>Load test</li>
              <li>Laporan hasil test</li>
              <li>Rekaman aplikasi Android</li>
            </ul>
          </div>
          <div className="lp-foot">
            <span>QAtalyst</span>
            <nav aria-label="Tautan bawah"><Link href="/recorder">Recorder</Link><Link href="/login">Masuk</Link></nav>
          </div>
        </div>
      </footer>
    </main>
  );
}
