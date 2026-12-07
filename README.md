# QAtalyst

Platform QA automation internal: rekam test UI web sekali, ekspor ke Playwright, Cypress, atau Selenium; jalankan load test k6; simpan riwayat dan laporan dalam satu tempat. Ini implementasi Fase 1 (MVP) dari BRD.

```
apps/web        Next.js (Vercel): UI, auth, API ingest/demo/cron. Tidak menjalankan browser.
apps/agent      QAtalyst Agent (CLI Node.js) di laptop QA: merekam, replay, dan k6.
packages/core   Action model, generator script, generator k6/JMeter, importer, parser laporan.
supabase/       Skema Postgres + Row Level Security + seed role/menu.
apps/web/public/playground   Sandbox latihan (situs statis) + REST API demo di /api/demo/items.
```

Alurnya: web menulis job ke tabel `jobs` → Agent di laptop mengambil job lewat Supabase Realtime → hasil (langkah, run, metrik) dikirim balik ke Supabase dan tampil live di web.

## 1. Supabase

1. Buat project Supabase (Free). Buka SQL Editor, jalankan isi `supabase/migrations/0001_init.sql`.
2. **Authentication > Sign In / Providers**
   - Matikan *Allow new users to sign up*. Akun baru masuk lewat undangan (Master Akun).
   - (Opsional) Aktifkan Google. Buat OAuth client di project Google Cloud perusahaan dengan tipe pengguna **Internal**, lalu minta admin Workspace menandainya *Trusted*.
3. **Authentication > URL Configuration**: Site URL = URL web app; tambahkan `https://<web>/auth/callback` ke Redirect URLs.
4. **Authentication > Emails > Invite user**: ganti link menjadi
   `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=invite&next=/reset`
5. **Authentication > Emails > Reset password**: atur masa berlaku link menjadi 30 menit (AUTH-03) di pengaturan OTP expiry.
6. Super Admin pertama: buat user di Authentication > Users > *Add user*, lalu di SQL Editor:
   ```sql
   update profiles set role_id = (select id from roles where name = 'Super Admin') where email = 'email-anda@kantor.co.id';
   ```
   Super Admin dan QA Lead wajib MFA: saat login pertama Anda diarahkan ke halaman pendaftaran TOTP.

## 2. Web app

```
npm install
cp apps/web/.env.example apps/web/.env.local   # isi nilainya
npm run dev                                     # http://localhost:3000
```

Deploy ke Vercel: Root Directory `apps/web`, isi environment variable yang sama dengan `.env.example`. Variabel `NEXT_PUBLIC_*` dibaca saat build, jadi redeploy setelah mengubahnya. Kode tidak memakai fitur khusus Vercel; `next build && next start` jalan di server mana pun bila perlu pindah ke self-host.

## 3. QAtalyst Agent (laptop QA)

Prasyarat: Node.js 20.19+, [k6](https://grafana.com/docs/k6/latest/set-up/install-k6/) untuk load test.

```
npm install
npx playwright install chromium
npm run agent -- login --url https://<project>.supabase.co --key <anon key>
npm run agent
```

- Agent hanya membuka koneksi keluar ke Supabase dan login sebagai akun QA itu sendiri; RLS memastikan Agent hanya melihat job milik akun tersebut. Sesi tersimpan di `~/.qatalyst/session.json`; `npm run agent -- logout` untuk mencabutnya.
- Nilai rahasia untuk replay (mis. `PASSWORD`) diisi di file `.env` di folder tempat Agent dijalankan. Nilai ini tidak pernah dikirim ke server.
- File untuk langkah upload diambil dari folder `fixtures/` di folder yang sama.

Saat merekam: klik dan ketik seperti biasa di Chromium yang terbuka. **Alt + klik** membuat assertion. Tab baru, download, upload, select, checkbox, dan radio terdeteksi otomatis. Field password otomatis menjadi `${PASSWORD}`.

## 4. GitHub Actions

`.github/workflows/maintenance.yml` butuh secret repo:

| Secret | Isi |
| --- | --- |
| `QATALYST_URL` | URL web app |
| `CRON_SECRET` | sama dengan `CRON_SECRET` di web app |
| `SUPABASE_DB_URL` | connection string Postgres (Project Settings > Database) |

Harian: hapus screenshot > 14 hari, detail run > 90 hari, log > 90 hari (sekaligus menjaga project Supabase tidak di-pause). Mingguan: backup skema `public` sebagai artifact 35 hari.

ZIP hasil ekspor sudah berisi `.github/workflows/e2e.yml` untuk regresi terjadwal di repo proyek test. Kirim hasilnya ke QAtalyst dengan ingest token project (menu Project):

```
curl -X POST "$QATALYST_URL/api/ingest?name=Regresi&env=staging" -H "Authorization: Bearer $QATALYST_INGEST_TOKEN" --data-binary @test-results/junit.xml
```

## Test

```
npm test
```

- `packages/core`: generator (tab baru, download, env var, peringatan Cypress), importer cURL/Postman/OpenAPI, script k6 divalidasi dengan `k6 inspect` (dilewati jika k6 tidak terpasang), JMeter, parser JUnit/Playwright/k6.
- `apps/agent`: merekam interaksi sungguhan di Playground dengan Chromium headless, lalu replay action model-nya (login + mask password, tab baru, download, upload, select/radio/checkbox, screenshot saat gagal).

## Status terhadap BRD (Fase 1)

Sudah ada: login email/password dengan lockout 5x/15 menit, Google Workspace terbatas domain, lupa password, MFA TOTP (wajib untuk role yang diatur), batas sesi 8 jam; Master Akun (undangan), Role (matriks izin + batas VU/durasi), Menu (sidebar dinamis), Environment, Allowlist; audit/aktivitas/execution log dengan filter dan CSV; dashboard (pass rate, run gagal, tren, flaky, kuota); Web Recorder lewat Agent dengan langkah live, kandidat locator berskor, edit/urutkan/hapus, assertion, mask secret, deteksi tab/download/upload, replay; ekspor Playwright TS, Cypress JS, Selenium Python (locator JSON, script, ZIP proyek); Playground; load test k6 (builder, import cURL/Postman/OpenAPI/HAR, flow dengan ekstraksi variabel, preset, threshold, grafik real-time, stop darurat, allowlist + batas role ditegakkan di database) dan ekspor k6/JMeter; History (filter, detail, screenshot, import JUnit/Playwright JSON/k6, ingest API); light/dark; Bugi dengan Mode Fokus; pencarian cepat Ctrl+K; checklist "Mulai di sini" di dashboard.

Belum: bahasa lain per framework (Playwright Python/Java/C#, Selenium Java/C#/JS), POM export, iframe di recorder, Pick Locator, rekam hover/scroll, CSV data-driven, form-data multipart, Cypress Mochawesome/Allure/JTL import, bandingkan run, link share, notifikasi, UI bahasa Inggris. Semua fitur Fase 2 (Android, Maestro/Appium, Google Drive, WebdriverIO, Robot Framework) dan Fase 3.
