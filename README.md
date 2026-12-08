# QAtalyst

Website untuk QA: buka situs, tekan Start, klik seperti biasa, lalu salin locator setiap elemen dalam format Playwright, Cypress, Selenium (Java/Python), CSS, atau XPath. Tamu bisa merekam dan menyalin; akun dipakai untuk menyimpan sesi.

```
apps/web        Next.js (Vercel): landing, recorder, akun, Tersimpan, admin.
apps/web/public/latihan   Halaman latihan "Toko Salju" yang direkam di recorder.
apps/extension  Ekstensi Chrome/Edge (Manifest V3) untuk merekam situs lewat URL.
packages/core   Mesin recorder (disuntikkan ke halaman), format locator, generator script.
supabase/       Skema Postgres + Row Level Security.
```

Halaman yang direkam (halaman latihan atau ZIP impor) berjalan di iframe `sandbox` tanpa `allow-same-origin`, jadi tidak bisa membaca cookie atau data QAtalyst. Recorder di dalamnya hanya mengirim langkah lewat `postMessage`. File ZIP dibaca di browser dan tidak diunggah. Situs lain direkam lewat ekstensi: ekstensi membuka situs di tab baru, dan recorder yang sama mengirim langkah ke QAtalyst. Hanya domain QAtalyst yang terdaftar di build yang boleh memberi perintah ke ekstensi (`externally_connectable`), dan izin baca diminta per domain yang direkam.

## 1. Supabase

1. Buat project Supabase (Free). Di SQL Editor jalankan `supabase/migrations/0001_init.sql`, lalu `0002_settings.sql`. Database yang sudah berjalan cukup menjalankan `0002_settings.sql`.
2. **Authentication > Sign In / Providers**: matikan *Allow new users to sign up*. Akun hanya dibuat oleh superadmin, jadi tidak perlu konfirmasi email atau Redirect URL.
3. Buat superadmin pertama: **Authentication > Users > Add user** (centang *Auto Confirm User*), lalu:
   ```sql
   update profiles set role = 'admin' where email = 'email-anda@contoh.com';
   ```
4. Akun berikutnya dibuat dari menu **Kelola akun** (`/admin/accounts`): superadmin menentukan kata sandi awal dan bisa meresetnya. Pengguna mengganti kata sandi sendiri lewat menu di pojok kanan atas.

## 2. Web app

```
npm install
cp apps/web/.env.example apps/web/.env.local   # isi nilainya
npm run dev                                     # http://localhost:3000
```

Deploy ke Vercel: Root Directory `apps/web`, environment variable sama dengan `.env.example`. Variabel `NEXT_PUBLIC_*` dibaca saat build, jadi redeploy setelah mengubahnya. `SUPABASE_SERVICE_ROLE_KEY` hanya di server, jangan diberi prefix `NEXT_PUBLIC_`.

## 3. Ekstensi Chrome

```
node apps/extension/build.mjs https://qatalyst-anda.vercel.app   # domain web app produksi (https)
node apps/extension/build.mjs                                     # development: http://localhost:3000
```

Hasilnya di `apps/extension/dist`. Pasang manual: `chrome://extensions` (atau `edge://extensions`) > aktifkan *Developer mode* > *Load unpacked* > pilih folder `dist`. ID ekstensi tetap `hdlbpapabndbijgmdhpaldecafkhfofm`. Kalau nanti terbit di Chrome Web Store (biaya daftar sekali US$5), isi `NEXT_PUBLIC_EXTENSION_ID` di web app dengan ID dari Web Store.

## 4. GitHub Actions

`.github/workflows/maintenance.yml` butuh secret repo:

| Secret | Isi |
| --- | --- |
| `QATALYST_URL` | URL web app |
| `CRON_SECRET` | sama dengan `CRON_SECRET` di web app |
| `SUPABASE_DB_URL` | connection string Postgres (Project Settings > Database) |

Harian: hapus log audit/aktivitas lebih lama dari retensi (default 90 hari, diatur admin di halaman Log) dan catatan percobaan login > 30 hari (sekaligus menjaga project Supabase tidak di-pause). Mingguan: backup skema `public` sebagai artifact 35 hari.

## Test

```
npm test
```

Menjalankan test `packages/core`, termasuk recorder di Chromium sungguhan (butuh `npx playwright install chromium`).
