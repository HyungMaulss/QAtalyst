# QAtalyst

Website untuk QA: buka situs, tekan Rekam, klik seperti biasa, lalu salin locator setiap elemen dalam format Playwright, Cypress, Selenium (Java/Python), CSS, atau XPath. Tamu bisa merekam dan menyalin; akun dipakai untuk menyimpan sesi.

```
apps/web        Next.js (Vercel): landing, recorder, akun, Tersimpan, admin.
apps/web/public/latihan   Halaman latihan "Toko Salju" yang direkam di recorder.
apps/extension  Ekstensi Chrome/Edge (Manifest V3), cadangan bila proxy recorder belum diaktifkan.
packages/core   Mesin recorder (disuntikkan ke halaman), format locator, generator script.
supabase/       Skema Postgres + Row Level Security.
```

Halaman yang direkam (halaman latihan atau ZIP impor) berjalan di iframe `sandbox` tanpa `allow-same-origin`, jadi tidak bisa membaca cookie atau data QAtalyst. Recorder di dalamnya hanya mengirim langkah lewat `postMessage`. File ZIP dibaca di browser dan tidak diunggah. Situs lain dibuka lewat proxy recorder (bagian 3) di dalam kotak browser recorder, tanpa ekstensi. Proxy memakai domain terpisah, jadi skrip situs yang direkam tidak bisa membaca sesi QAtalyst. Kalau proxy belum diaktifkan, situs lain direkam lewat ekstensi (bagian 4): ekstensi membuka situs di tab baru, dan recorder yang sama mengirim langkah ke QAtalyst. Hanya domain QAtalyst yang terdaftar di build yang boleh memberi perintah ke ekstensi (`externally_connectable`), dan izin baca diminta per domain yang direkam.

## 1. Supabase

1. Buat project Supabase (Free). Di SQL Editor jalankan `supabase/migrations/0001_init.sql`, `0002_settings.sql`, lalu `0003_load_menu.sql`. Database yang sudah berjalan cukup menjalankan file yang belum pernah dijalankan.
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

## 3. Proxy recorder (rekam situs lain tanpa ekstensi)

Saat pengguna mengetik alamat di recorder, situs itu dimuat lewat server QAtalyst di domain terpisah, lalu recorder disisipkan. Login, cookie, redirect, `fetch`, dan navigasi SPA tetap jalan. Hanya akun yang sudah masuk yang bisa memakainya.

1. Tambahkan domain kedua ke project Vercel yang sama, misalnya `px.domainmu.com` (**Settings > Domains**). Pakai subdomain dari domain web app, misalnya web app di `qa.domainmu.com` dan proxy di `px.domainmu.com`, supaya cookie login situs yang direkam tetap jalan di Safari dan Firefox.
2. Isi environment variable `PROXY_ORIGIN=https://px.domainmu.com`, lalu redeploy (dibaca saat build).
3. Opsional: `PROXY_SECRET` (string acak panjang). Kalau kosong, kunci diturunkan dari `SUPABASE_SERVICE_ROLE_KEY`.

Proxy menolak alamat lokal dan jaringan internal (`localhost`, `10.x`, `192.168.x`, metadata cloud). Saat self-host di jaringan kantor, host internal tertentu bisa diizinkan lewat `PROXY_ALLOW_PRIVATE=staging.kantor.local,10.0.0.5`.

Batasan: WebSocket tidak diteruskan, login lewat popup (mis. "Masuk dengan Google") dibuka di kotak yang sama dan bisa gagal, dan halaman di atas 8 MB ditolak. Untuk situs seperti itu, pakai ekstensi.

## 4. Ekstensi Chrome

```
node apps/extension/build.mjs https://qatalyst-anda.vercel.app   # domain web app produksi (https)
node apps/extension/build.mjs                                     # development: http://localhost:3000
```

Hasilnya di `apps/extension/dist`. Pasang manual: `chrome://extensions` (atau `edge://extensions`) > aktifkan *Developer mode* > *Load unpacked* > pilih folder `dist`. ID ekstensi tetap `hdlbpapabndbijgmdhpaldecafkhfofm`. Kalau nanti terbit di Chrome Web Store (biaya daftar sekali US$5), isi `NEXT_PUBLIC_EXTENSION_ID` di web app dengan ID dari Web Store.

## 5. GitHub Actions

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
