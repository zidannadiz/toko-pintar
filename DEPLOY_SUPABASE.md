# Deploy Toko Pintar ke Supabase dan Cloudflare

Backend FastAPI berjalan sebagai Python Worker. Data tetap disimpan di Supabase pada tabel `public.app_documents` dan foto produk di bucket privat `product-images`. Skema ini dipertahankan agar data yang sudah ada tidak dihapus saat pemindahan hosting.

## Supabase

Skema berada di `backend/supabase_schema.sql`. Jalankan hanya jika belum pernah dijalankan pada proyek Supabase ini. Jika sebelumnya sudah dijalankan, jangan jalankan ulang untuk migrasi hosting ini.

Siapkan Project URL dan **secret server key** (`sb_secret_...`). Jangan gunakan publishable key untuk Worker dan jangan menaruh secret pada frontend atau GitHub.

## Deploy API Worker

1. Buka terminal pada folder `backend`.
2. Pasang Python 3.13+, `uv`, dan akun CLI Wrangler/Cloudflare.
3. Jalankan `uv run pywrangler deploy`.
4. Atur secrets Worker berikut melalui Cloudflare Dashboard → Workers & Pages → `toko-pintar-api` → Settings → Variables and Secrets:
   - `SUPABASE_URL`
   - `SUPABASE_SECRET_KEY`
   - `JWT_SECRET` (buat nilai acak panjang)
   - `INITIAL_ADMIN_EMAIL`
   - `INITIAL_ADMIN_PASSWORD` (minimal 8 karakter)
   - `INITIAL_ADMIN_NAME` (opsional, default Admin)
5. Pada `backend/wrangler.jsonc`, ganti `https://REPLACE-WITH-YOUR-PAGES-PROJECT.pages.dev` dengan domain Pages yang tepat, lalu deploy ulang. CORS hanya mengizinkan domain yang dicantumkan.
6. Pastikan `https://<nama-worker>.workers.dev/api/health` memberi status `ok`.

> Worker membuat pengaturan toko dan akun admin awal saat permintaan pertama tiba. Jangan mengubah tabel atau mengimpor data sebelum memastikan aplikasi dapat masuk.

## Deploy frontend ke Cloudflare Pages

1. Buat Pages project dari repo GitHub `zidannadiz/toko-pintar`.
2. Root directory: `frontend`; build command: `yarn build`; output directory: `build`.
3. Tambahkan `REACT_APP_BACKEND_URL` pada environment variables Pages dengan URL Worker, tanpa `/api`, misalnya `https://toko-pintar-api.<akun>.workers.dev`.
4. Jalankan deployment ulang Pages setelah mengatur variable tersebut.

## Catatan paket Cloudflare

Paket Workers Free membatasi CPU hingga 10 ms per permintaan. Login memakai PBKDF2 310.000 putaran untuk menjaga keamanan hash kata sandi; uji login pada Worker. Jika terkena batas CPU, gunakan Workers Paid dengan batas CPU yang lebih tinggi. Jangan menurunkan putaran hash hanya untuk melewati batas.

## Data dan skema

Migrasi hosting ini mempertahankan model dokumen Supabase yang sudah dipasang (`app_documents` dan RPC terkait). Tidak ada tabel atau data yang dihapus. Jika nantinya ingin mengubahnya menjadi tabel POS relasional, buat migrasi tambahan yang menyalin dan memverifikasi data terlebih dahulu.
