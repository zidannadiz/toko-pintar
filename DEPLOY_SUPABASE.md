# Migrasi dan publish Toko Pintar

Backend menggunakan Supabase PostgreSQL melalui API server FastAPI. Data aplikasi disimpan pada tabel `app_documents` sebagai dokumen JSONB per koleksi agar route yang sudah ada tetap berfungsi. Storage foto produk memakai bucket privat Supabase `product-images`.

## 1. Siapkan Supabase

1. Buka proyek Supabase `toko-pintar` → **SQL Editor** → **New query**.
2. Buka `backend/supabase_schema.sql`, salin seluruh isinya, lalu jalankan satu kali.
3. Di **Project Settings → API**, salin Project URL dan **Secret key/server key**. Gunakan kunci server `sb_secret_...` (atau `service_role` lama) hanya di Render. Jangan gunakan `sb_publishable_...` untuk backend dan jangan pernah menaruh kunci server di Cloudflare/frontend atau GitHub.

Skema ini membuat tabel dokumen, indeks, fungsi pencarian/perubahan yang digunakan adapter, serta bucket privat foto. Tabel mengaktifkan RLS dan aksesnya hanya lewat backend dengan kunci server.

## 2. Deploy API ke Render

1. Hubungkan repo GitHub `zidannadiz/toko-pintar` di Render. Berkas `render.yaml` menyiapkan service Python.
2. Isi environment service:
   - `SUPABASE_URL`: Project URL Supabase.
   - `SUPABASE_SECRET_KEY`: kunci server Supabase.
   - `INITIAL_ADMIN_EMAIL`: email admin pertama.
   - `INITIAL_ADMIN_PASSWORD`: kata sandi admin kuat (minimal 8 karakter).
   - `CORS_ORIGINS`: domain Cloudflare Pages, misalnya `https://toko-pintar.pages.dev`.
   - Render membuat `JWT_SECRET` otomatis.
3. Deploy dan pastikan pemeriksaan `https://<nama-service>.onrender.com/api/health` menampilkan status `ok`.

> Seed admin hanya dibuat jika email dan kata sandi awal diisi. Setelah dibuat, ubah kata sandi sesuai prosedur keamanan toko.

## 3. Deploy frontend ke Cloudflare Pages

1. Buat Pages project dari repo yang sama.
2. Set **Root directory** ke `frontend`, build command `yarn build`, dan output directory `build`.
3. Tambahkan environment variable `REACT_APP_BACKEND_URL` dengan URL service Render tanpa `/api`, misalnya `https://toko-pintar-api.onrender.com`.
4. Setelah deployment frontend mendapat domain tetap, pastikan `CORS_ORIGINS` di Render berisi domain tersebut lalu deploy ulang API.

## Catatan migrasi

Skema awal berupa dokumen JSONB sengaja mempertahankan API penyimpanan yang dipakai route, sehingga tidak memerlukan penulisan ulang seluruh modul transaksi. Pencarian masih memakai fungsi SQL generik dan bukan tabel relasional khusus per entitas; untuk volume sangat besar, langkah lanjutan yang disarankan adalah memindahkan transaksi dan stok ke tabel relasional dan RPC transaksi atomik. Kode ini tidak menyalin data lama dari layanan sebelumnya. Impor backup JSON TokoPOS dapat dilakukan setelah admin masuk melalui menu pemulihan aplikasi.
