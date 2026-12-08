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
            <h1><span>Buka situs.</span><span>Tekan Start.</span><span>Salin locator.</span></h1>
            <p className="lead">Rekam klik di browser, dapatkan locator untuk Playwright, Cypress, atau Selenium.</p>
            <div className="cta">
              <Link className="btn go" href="/recorder"><Icon name="rec" />Mulai merekam</Link>
              <a className="btn ghost" href="#coba">Coba demonya</a>
            </div>
          </div>
          <HeroDemo />
        </div>
      </section>

      <section className="band leaf" id="coba">
        <div className="wrap">
          <h2>Coba di sini</h2>
          <p className="sub">Tidak perlu daftar.</p>
          <div className="tries"><InspectDemo /><ListDemo /></div>
          <div className="soon"><span>Segera:</span><span>Load test</span><span>Report</span><span>Mobile Android</span></div>
        </div>
      </section>

      <section className="band" id="cara">
        <div className="wrap">
          <h2>Tiga langkah</h2>
          <div className="steps3">
            <div className="s3"><span className="si"><Icon name="globe" size={26} /></span><h3>Buka URL</h3><p>Ketik alamat, pakai halaman latihan, atau impor proyek.</p></div>
            <div className="s3"><span className="si"><Icon name="rec" size={26} /></span><h3>Rekam</h3><p>Tekan Start, lalu klik dan isi form seperti biasa.</p></div>
            <div className="s3"><span className="si"><Icon name="copy" size={26} /></span><h3>Salin</h3><p>Ambil locator satu per satu atau semua sekaligus.</p></div>
          </div>
          <div className="two">
            <div className="a"><h3>Tanpa akun</h3><p>Rekam dan salin locator. Rekaman tersimpan di browser ini.</p></div>
            <div className="b"><h3>Dengan akun</h3><p>Simpan sesi dan buka lagi kapan saja. Rekamanmu tetap ada saat kamu masuk.</p></div>
          </div>
        </div>
      </section>

      <footer className="band forest end">
        <div className="wrap">
          <div className="mini-bugi"><Bugi /></div>
          <h2>Siap mencoba?</h2>
          <Link className="btn go" href="/recorder">Mulai merekam<Icon name="arrow" /></Link>
          <div className="foot">
            <span>QAtalyst. Kata sandi yang kamu ketik saat merekam tidak pernah disimpan.</span>
            <nav aria-label="Tautan bawah"><Link href="/recorder">Recorder</Link><Link href="/login">Masuk</Link></nav>
          </div>
        </div>
      </footer>
    </main>
  );
}
