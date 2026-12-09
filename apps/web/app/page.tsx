import Link from 'next/link';
import { HeroDemo, InspectDemo, ListDemo } from '@/components/LandingDemos';
import { Bugi } from '@/components/Bugi';
import { Icon } from '@/components/icons';

export default function Home() {
  return (
    <main>
      <section className="hero">
        <div className="wrap">
          <div>
            <h1>Rekam klik di browser, lalu salin locator-nya.</h1>
            <p className="lead">QAtalyst mencatat klik dan isian form, lalu menuliskan locator setiap elemen untuk Playwright, Cypress, Selenium (Java dan Python), CSS, atau XPath. Kata sandi yang kamu ketik tidak ikut tercatat.</p>
            <div className="cta">
              <Link className="btn go" href="/recorder"><Icon name="rec" />Buka recorder</Link>
              <a className="btn ghost" href="#coba">Coba di halaman ini</a>
            </div>
            <p className="note hero-note">Gratis dan tanpa daftar. Akun hanya perlu untuk menyimpan sesi.</p>
          </div>
          <HeroDemo />
        </div>
      </section>

      <section className="band leaf" id="coba">
        <div className="wrap">
          <h2>Coba sebelum membuka recorder</h2>
          <p className="sub">Kedua contoh ini memakai mesin yang sama dengan recorder.</p>
          <div className="tries"><InspectDemo /><ListDemo /></div>
        </div>
      </section>

      <section className="band how" id="cara">
        <div className="wrap">
          <div>
            <h2>Cara kerjanya</h2>
            <p className="sub">Satu sesi rekaman biasanya selesai dalam beberapa menit.</p>
          </div>
          <ol className="flow">
            <li>
              <span className="num" aria-hidden="true">1</span>
              <div>
                <h3>Pilih halaman yang mau direkam</h3>
                <p>Halaman latihan Toko Salju langsung bisa dipakai. Situs lain cukup diketik alamatnya setelah masuk, dan build statis bisa diimpor sebagai ZIP.</p>
              </div>
            </li>
            <li>
              <span className="num" aria-hidden="true">2</span>
              <div>
                <h3>Tekan Rekam, lalu pakai situsnya seperti biasa</h3>
                <p>Setiap klik, isian, dan pilihan dropdown menjadi satu langkah. <kbd>Alt</kbd> + klik pada teks membuat assertion. Tekan Pause untuk bagian yang tidak perlu dicatat.</p>
                <p className="note">Pintasan: <kbd>Alt</kbd><kbd>Shift</kbd><kbd>R</kbd> mulai, <kbd>P</kbd> jeda, <kbd>S</kbd> selesai.</p>
              </div>
            </li>
            <li>
              <span className="num" aria-hidden="true">3</span>
              <div>
                <h3>Salin hasilnya</h3>
                <p>Salin satu locator, semuanya sekaligus, atau sebagai page object. Daftar locator juga bisa diunduh sebagai CSV atau JSON.</p>
              </div>
            </li>
          </ol>
        </div>
      </section>

      <section className="band acct" id="akun">
        <div className="wrap">
          <div>
            <h2>Perlu akun?</h2>
            <p className="sub">Tidak untuk merekam. Akun dipakai untuk menyimpan sesi, dan dibuat oleh admin timmu.</p>
          </div>
          <table className="cmp">
            <thead><tr><th scope="col"><span className="sr-only">Fitur</span></th><th scope="col">Tanpa akun</th><th scope="col">Dengan akun</th></tr></thead>
            <tbody>
              <tr><th scope="row">Rekam, salin, dan ekspor locator</th><td>Bisa</td><td>Bisa</td></tr>
              <tr><th scope="row">Rekam situsmu sendiri lewat URL</th><td>Tidak, hanya halaman latihan dan impor proyek</td><td>Bisa, langsung di recorder</td></tr>
              <tr><th scope="row">Rekaman disimpan di</th><td>Browser ini, hanya draf terakhir</td><td>Akunmu, di menu Tersimpan</td></tr>
              <tr><th scope="row">Dibuka dari perangkat lain</th><td>Tidak</td><td>Bisa</td></tr>
            </tbody>
          </table>
        </div>
      </section>

      <footer className="band forest end">
        <div className="wrap">
          <div className="mini-bugi"><Bugi /></div>
          <div className="end-main">
            <h2>Halaman latihan sudah siap direkam.</h2>
            <p>Tidak perlu akun atau ekstensi untuk mencobanya.</p>
            <Link className="btn go" href="/recorder">Buka recorder</Link>
          </div>
          <div className="next">
            <h3>Sedang dikerjakan</h3>
            <ul>
              <li>Load test <span className="tag">Segera</span></li>
              <li>Laporan hasil test <span className="tag">Segera</span></li>
              <li>Rekaman aplikasi Android <span className="tag">Segera</span></li>
            </ul>
          </div>
          <div className="foot">
            <span>QAtalyst</span>
            <nav aria-label="Tautan bawah"><Link href="/recorder">Recorder</Link><Link href="/login">Masuk</Link></nav>
          </div>
        </div>
      </footer>
    </main>
  );
}
