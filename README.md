# SiPinter
Aplikasi bantuan penilaian hasil tugas dan ujian mahasiswa

**Aplikasi:** https://sipinter.ilkham.my.id · **Dokumentasi:** https://ilkhamabdillah.github.io/SiPinter/

Dosen mengunggah PDF hasil scan lembar jawaban, AI membaca tulisan tangan (OCR) dan menilai setiap jawaban terhadap kunci jawaban, lalu dosen meninjau, mengoreksi, dan memverifikasi nilainya.

TIF Team  
Ketua Kelompok: Muhammad Fachry Alfareeza - 24/540199/TK/59922  
Anggota 1: Muhammad Ilkham Abdillah - 24/537977/TK/59653  
Anggota 2: Monica Anastasya Dantina - 24/544527/TK/60525  

## Arsitektur

Dokumentasi lengkap: [Dokumentasi SiPinter](https://ilkhamabdillah.github.io/SiPinter/)

Repository dibagi menjadi proyek-proyek yang berdiri sendiri, masing-masing dengan `Dockerfile`:

| Folder | Isi |
| --- | --- |
| `frontend/` | Frontend Next.js (App Router, React, TypeScript, Tailwind CSS). `package.json` + lockfile sendiri |
| `backend/` | Backend Express.js + Node.js + TypeScript, akses PostgreSQL lewat `pg` (connection pool, query berparameter), validasi Zod. `package.json` + lockfile sendiri |
| `backend/database/` | Migrasi SQL (`migrations/0001_*.sql`, ...), seed, init Postgres lokal, dan `scripts/create-app-user.sql` (user least-privilege RDS) |
| `backend/src/modules/grading/` | Penilaian otomatis: worker di proses backend → PDF jadi gambar → AI provider aktif (OCR + penilaian) → simpan jawaban dan nilai |
| `ml/` | Alat evaluasi OCR (Python, CER/WER) untuk membandingkan model; terpisah dari aplikasi. Lihat [`ml/README.md`](ml/README.md) |
| `docs/` | Situs dokumentasi (GitHub Pages / Jekyll) |
| `docker-compose.yml` | Stack **produksi** di EC2: `nginx` (image resmi, konfigurasi di server) + `frontend` + `backend` |
| `docker-compose.dev.yml` | PostgreSQL dan S3 mock (`adobe/s3mock`, bucket `sipinter-dev`) lokal **khusus development** |
| `.github/workflows/ci-cd.yml` | CI (lint, typecheck, test, build) di setiap branch dan PR + CD (image ke GHCR → deploy ke EC2) hanya saat push ke `main` |
| `package.json` (root) | Hanya script pembantu development (`dev`, `test`, `db:*`) |

Browser hanya berbicara dengan satu origin. Request ke `/api/*` diteruskan ke Express oleh Next.js (rewrite di `frontend/next.config.ts`) saat development, dan oleh Nginx saat produksi. Frontend tidak pernah terhubung langsung ke PostgreSQL.

## Prasyarat

- Node.js 22.13 atau lebih baru
- Docker (untuk database dan S3 mock lokal)

## Menjalankan aplikasi (development)

```bash
cp backend/.env.example backend/.env     # nilai default sudah cocok dengan database Docker lokal
npm install              # juga menginstal dependency backend/ dan frontend/ (postinstall)
npm run db:up            # jalankan PostgreSQL (port host 5433) dan S3 mock (port 9090) lokal
npm run db:migrate       # terapkan migrasi
npm run db:seed          # isi data contoh (menghapus data lama di database dev)
npm run dev              # API di http://localhost:4000, web di http://localhost:3000
```

Cek API: buka http://localhost:3000/api/health dan http://localhost:3000/api/health/db.

Akun untuk mencoba aplikasi di https://sipinter.ilkham.my.id:

| Email | Password | Role |
| --- | --- | --- |
| `admin@sipinter.id` | `admin123` | admin |
| `ilkham@sipinter.id` | `ilkham123` | lecturer |
| `tasya@sipinter.id` | `tasya123` | lecturer |
| `fachry@sipinter.id` | `fachry123` | lecturer |

Akun development lokal dibuat oleh `npm run db:seed` (lihat `backend/database/seeds/0001_dev_data.sql`).

Mencoba penilaian otomatis di lokal: login sebagai admin seed, buka **Pengaturan → AI Provider**, isi API key OpenRouter dan model (mis. `nvidia/nemotron-3.5-super-vl:free`), klik "Jadikan provider aktif". `SETTINGS_ENCRYPTION_KEY` di `backend/.env` harus diisi (`openssl rand -base64 32`) agar API key bisa disimpan.

## Perintah

Semua perintah dijalankan dari root repository.

| Perintah | Fungsi |
| --- | --- |
| `npm run dev` | Jalankan API dan web bersamaan (`dev:api` / `dev:web` untuk salah satunya) |
| `npm run build` | Build backend dan frontend |
| `npm run lint` | ESLint backend dan frontend |
| `npm run typecheck` | Pemeriksaan tipe TypeScript |
| `npm test` | Unit test + integration test database (butuh `TEST_DATABASE_URL`, lihat di bawah) |
| `npm run db:up` / `npm run db:down` | Nyalakan / matikan PostgreSQL lokal. `npm run db:down -- -v` juga **menghapus** datanya |
| `npm run db:migrate` | Terapkan migrasi yang belum dijalankan |
| `npm run db:seed` | Kosongkan tabel lalu isi data contoh. Ditolak jika `NODE_ENV=production` atau host-nya AWS RDS |
| `npm run user:create -- --name "Nama" --email a@kampus.ac.id --role admin` | Buat akun (mis. admin pertama di RDS). Password ditanyakan tanpa ditampilkan, atau dibaca dari stdin |
| `npm run grading:try -- --pdf lembar.pdf --key kunci.csv` | Uji OCR + penilaian AI pada satu lembar jawaban tanpa database/S3 (model via OpenRouter, butuh `OPENROUTER_API_KEY` di `backend/.env`). `--help` untuk opsi |

## API

Dokumentasi lengkap (body, contoh respons, kode error, dan cara testing dengan Postman): [`backend/API.md`](backend/API.md).

Format respons:

- Sukses: `{ "data": ... }`
- Gagal: `{ "error": { "code": "VALIDATION_ERROR", "message": "...", "details": [...] } }`

Error tak terduga selalu dikembalikan sebagai `500 INTERNAL_ERROR` tanpa detail SQL/stack trace (detail hanya dicatat di log server).

| Endpoint | Keterangan |
| --- | --- |
| `GET /api/health` | API hidup (tidak menyentuh database) |
| `GET /api/health/db` | Konektivitas database; `503 DATABASE_UNAVAILABLE` jika gagal |
| `GET /api/health/ai` | Konektivitas provider AI aktif; `503 AI_PROVIDER_NOT_CONFIGURED` / `AI_PROVIDER_UNAVAILABLE` |
| `POST /api/auth/login` | `{ email, password }` → set cookie sesi, kembalikan user |
| `POST /api/auth/logout` | Hapus sesi di server dan cookie (`204`) |
| `GET /api/auth/me` | User yang sedang login, atau `401 UNAUTHENTICATED` |
| `GET /api/users` | Daftar user — **admin saja** |
| `POST /api/users` | `{ name, email, role, password }` → buat akun — **admin saja** |
| `GET /api/students` | Daftar mahasiswa (NIM, nama, prodi, angkatan) untuk memilih pemilik lembar jawaban |
| `POST /api/students` | `{ student_id, name, email?, study_program?, enrollment_year? }` → tambah mahasiswa — **admin saja** |
| `GET /api/exams` | Ujian milik dosen yang login (admin: semua ujian), beserta jumlah soal, lembar jawaban, dan yang sudah dinilai |
| `POST /api/exams` | `{ exam_name, exam_date: "YYYY-MM-DD", exam_code, question_types }` → buat ujian milik user yang login |
| `GET` / `PATCH` / `DELETE /api/exams/:examId` | Detail, ubah sebagian, atau hapus ujian beserta seluruh isinya dan file-nya di S3 |
| `GET /api/exams/:examId/answer-key/template` | Template CSV kunci jawaban (`<kode>_kunci.csv`) |
| `POST /api/exams/:examId/answer-key` | Upload CSV (multipart `file`) → ganti semua soal + kunci jawaban (semua baris valid atau tidak ada yang disimpan) |
| `POST /api/exams/:examId/answer-key/extract` | Baca PDF soal dengan AI → pratinjau soal + kunci (tidak disimpan) |
| `POST /api/exams/:examId/answer-key/rows` | `{ rows }` (kolom sama dengan CSV) → simpan pratinjau yang sudah diperiksa dosen, validasi sama dengan CSV |
| `PUT` / `GET` / `DELETE /api/exams/:examId/question-paper` | Upload PDF soal, lihat (redirect ke URL S3 sementara), atau hapus |
| `GET /api/exams/:examId/questions` | Soal berurutan menurut nomor, beserta kunci jawaban (`answer_key`) |
| `POST /api/exams/:examId/questions` | `{ question_number, question_type, question_text, answer_key?: { correct_answer, keywords? } }` — soal dan kunci disimpan dalam satu transaksi |
| `GET` / `PATCH` / `DELETE /api/exams/:examId/questions/:questionId` | Detail, ubah sebagian (`answer_key: null` menghapus kunci), atau hapus soal |
| `GET /api/exams/:examId/answer-sheets` | Lembar jawaban ujian + nama mahasiswa + nilai (sekaligus rekap hasil ujian) |
| `POST /api/exams/:examId/answer-sheets` | `{ student_id }` → daftarkan lembar jawaban mahasiswa (`409` jika sudah ada, `422` jika NIM tidak dikenal) |
| `POST /api/exams/:examId/answer-sheets/upload` | Multipart `file`: `<kode>_<NIM>.pdf`, `<NIM>.pdf`, atau `<kode>.zip` berisi PDF-PDF tersebut, opsional `replace=true` → cek PDF bisa dibuka, simpan ke S3, buat lembar jawaban, dan langsung antrekan penilaian AI bila provider aktif |
| `POST /api/exams/:examId/answer-sheets/verify` | `{ sheet_ids }` → verifikasi massal, semua atau tidak sama sekali |
| `GET /api/exams/:examId/answer-sheets/export.xlsx` | Rekap Excel: poin per soal, per tipe, total, dan status |
| `GET /api/answer-sheets/:sheetId/file` | Redirect ke URL S3 sementara (5 menit) untuk melihat PDF lembar jawaban |
| `GET /api/answer-sheets/:sheetId` | Lembar jawaban: semua soal ujian, jawaban mahasiswa, dan nilai |
| `PATCH /api/answer-sheets/:sheetId` | `{ verification_status: "pending" \| "verified" }` — hanya lembar yang sudah dinilai yang bisa `verified` |
| `PUT /api/answer-sheets/:sheetId/answers/:questionId` | `{ student_answer_text }` (1–10.000 karakter) → koreksi teks hasil OCR oleh dosen; isian/uraian dinilai ulang AI dari teks koreksi |
| `PUT /api/answer-sheets/:sheetId/answers/:questionId/score` | `{ points, note }` → nilai dosen untuk satu soal (catatan wajib); nilai lembar dihitung ulang |
| `POST /api/answer-sheets/:sheetId/answers/confirm` | Konfirmasi semua teks OCR lembar ini sudah diperiksa |
| `DELETE /api/answer-sheets/:sheetId` | Hapus lembar jawaban beserta jawaban, nilai, dan PDF-nya |
| `GET /api/exams/:examId/grading` | Status antrean penilaian AI ujian (jumlah per status, progres terbaru, alasan tidak bisa dimulai) |
| `POST /api/exams/:examId/grading` | `{ sheet_ids? }` → antrekan lembar yang dicentang (dinilai ulang), atau semua yang belum dinilai/gagal (`202`) |
| `DELETE /api/exams/:examId/grading` | Hentikan penilaian: keluarkan lembar dari antrean dan batalkan yang sedang diproses |
| `GET /api/settings/ai`, `PUT /api/settings/ai/:provider`, `PUT /api/settings/ai/active`, `POST /api/settings/ai/:provider/test` | Pengaturan AI provider (API key terenkripsi, tidak pernah dikirim balik) — **admin saja** |
| `GET /api/settings/connectivity/:target` | Tes koneksi `database`, `storage` (S3), `ai_provider` — **admin saja** |

Aturan data ujian:

- Dosen hanya bisa melihat dan mengubah ujian miliknya (beserta soal dan lembar jawabannya). Admin bisa mengakses semua ujian. Ujian milik orang lain dijawab `404`, sama seperti ujian yang tidak ada.
- `question_type`: `multiple_choice`, `short_answer`, atau `essay` (menentukan cara penilaian). `verification_status`: `pending` (belum ditinjau dosen) atau `verified`. Keduanya juga dijaga `CHECK` constraint di migrasi `0003`.
- Jawaban (`answers`) dan nilai (`scores`) ditulis oleh pipeline penilaian (backend memanggil AI provider), bukan dikirim dari browser. Dosen punya keputusan akhir: boleh mengoreksi **teks** jawaban hasil OCR dan memberi **nilai per soal**; nilai akhir lembar selalu dihitung server. Lembar yang sudah `verified` tidak bisa diubah.
- `exam_code`: 3–30 huruf kecil/angka, tanpa `_`, unik di seluruh sistem. Nama file upload lembar jawaban diawali kode ini.
- `question_types`: format soal yang dicentang saat membuat ujian; soal hanya boleh bertipe ini. Setiap soal punya bobot `points` (default 1).
- `file_path` / `question_paper_path` (lokasi PDF di S3) tidak pernah dikirim ke client; API hanya memberi `has_file` / `question_paper` dan URL presigned berumur pendek.
- Detail upload dan format CSV: [Dokumentasi API](backend/API.md).

## Autentikasi & otorisasi

- Hanya **dosen (`lecturer`) dan admin** yang bisa login (tabel `users`). Tabel `students` hanyalah data mahasiswa hasil normalisasi; mahasiswa tidak punya akun.
- Tidak ada pendaftaran mandiri: akun dibuat oleh admin (`POST /api/users`) atau lewat `npm run user:create`.
- Password di-hash dengan **scrypt** bawaan Node.js (parameter OWASP, salt acak per user). Hash tidak pernah dikirim ke client. Minimal 8 karakter.
- **Sesi**: token acak 256-bit di cookie `httpOnly`, `SameSite=Lax`, `Path=/`; di produksi juga `Secure` dengan prefix `__Host-`. Database hanya menyimpan hash SHA-256 token (tabel `sessions`), jadi dump database tidak bisa dipakai untuk membajak sesi.
- **Kedaluwarsa**: absolut `SESSION_TTL_HOURS` jam (default 12) sejak login, lalu harus login ulang.
- **Logout** menghapus baris sesi di server, sehingga cookie lama langsung tidak berlaku.
- **CSRF**: cookie `SameSite=Lax` + pemeriksaan header `Origin` (request POST/PUT/PATCH/DELETE dari origin selain `APP_ORIGIN`/`CORS_ORIGINS` ditolak `403`) + API hanya menerima body JSON.
- **Brute force**: maksimal 5 login gagal per (IP, email) dan 50 percobaan per IP per 15 menit (`429`). Penghitung disimpan di memori, jadi berlaku per instance API.
- Email unknown dan password salah memberi respons dan waktu proses yang sama, agar tidak membocorkan email yang terdaftar.
- Otorisasi selalu dicek di API (`requireAuth`, `requireRole`). Redirect di layout dashboard Next.js hanya untuk navigasi, bukan pengamanan.

## Database & migrasi

- Migrasi dijalankan berurutan sesuai nama file, masing-masing dalam satu transaksi, dan dicatat di tabel `schema_migrations` beserta checksum. Runner memakai advisory lock sehingga dua proses tidak bisa migrasi bersamaan.
- **Jangan mengubah file migrasi yang sudah diterapkan** — runner akan menolak jika checksum berubah. Buat file baru, mis. `0002_add_exam_duration.sql`.
- Seed (`backend/database/seeds`) dijalankan dalam satu transaksi dan bersifat repeatable: tabel dikosongkan (`TRUNCATE ... RESTART IDENTITY`) sebelum data dimasukkan.
- Kolom `users.password` berisi hash scrypt (`scrypt$N$r$p$salt$hash`), bukan password asli.

### Integration test database

`npm test` menjalankan migrasi + seed sungguhan terhadap `TEST_DATABASE_URL` (database `sipinter_test`, dibuat otomatis oleh `docker-compose.dev.yml`). Nama database **wajib** berakhiran `_test` karena test menghapus seluruh schema `public`. Jika variabel ini tidak di-set, test database dilewati (skipped).

Jika volume Docker sudah ada sebelum `backend/database/dev/init` ditambahkan, buat database test secara manual:

```bash
docker exec sipinter-dev-postgres-1 psql -U sipinter -c "CREATE DATABASE sipinter_test"
```

## Deployment

Setiap push ke branch mana pun dan setiap pull request ke `main` menjalankan lint, typecheck, test, dan build. Setiap push ke `main` juga menjalankan test, mem-build image `backend` dan `frontend`, push ke GitHub Container Registry, lalu men-deploy-nya ke EC2 lewat SSH (`docker compose pull` → migrasi → `docker compose up -d` → reload nginx). Persiapan EC2, secret GitHub yang dibutuhkan, dan catatan HTTPS: [Deployment ke EC2](docs/Moduls/deployment.md).

## AWS S3 (file upload)

PDF soal dan lembar jawaban disimpan di bucket `sipinter-storage` (`ap-southeast-1`). Backend memakai IAM role EC2 (`SiPinterEC2S3Role`), bukan access key, dan butuh IMDSv2 hop limit 2 agar container bisa memakai role tersebut. Isi `S3_BUCKET` dan `AWS_REGION` di `.env.production`, lalu naikkan `client_max_body_size` nginx di atas batas ZIP. Langkah lengkap: [Deployment ke EC2 § 2a](docs/Moduls/deployment.md#2a-penyimpanan-file-s3).

## AWS RDS (catatan konfigurasi)

Saat menyiapkan RDS:

1. Letakkan RDS di subnet privat; izinkan inbound 5432 hanya dari security group backend. Jangan aktifkan public access kecuali benar-benar diperlukan.
2. Jalankan migrasi dengan role pemilik schema (mis. master user), lalu buat user aplikasi least-privilege:
   ```bash
   psql "host=<endpoint> dbname=<db> user=<admin> sslmode=verify-full sslrootcert=global-bundle.pem" \
     -v app_user=sipinter_app -v app_password='<password-kuat>' \
     -f backend/database/scripts/create-app-user.sql
   ```
   User ini hanya bisa `SELECT/INSERT/UPDATE/DELETE`, tidak bisa membuat/menghapus tabel atau mengubah `schema_migrations`.
   Buat admin pertama dengan `npm run user:create -- --name ... --email ... --role admin` (seed ditolak di RDS).
3. Unduh CA bundle RDS (`https://truststore.pki.rds.amazonaws.com/global/global-bundle.pem`), lalu set di `.env.production` server (image backend sudah berisi CA bundle di `/etc/ssl/certs/rds-global-bundle.pem`):
   ```
   DATABASE_URL=postgres://sipinter_app:<password>@<endpoint>:5432/<db>
   DATABASE_SSL=verify-full
   DATABASE_SSL_CA_PATH=/etc/ssl/certs/rds-global-bundle.pem
   ```
   Jangan menaruh `sslmode` di `DATABASE_URL`; API menolaknya agar pengaturan TLS hanya ada di `DATABASE_SSL`. Dengan `NODE_ENV=production`, API menolak berjalan tanpa TLS dan tanpa `APP_ORIGIN` (mis. `https://sipinter.example.com`).

## Produksi

- **Domain:** `sipinter.ilkham.my.id` adalah satu-satunya origin yang dipakai browser (`/` → frontend, `/api/*` → backend). HTTPS dari Let's Encrypt.
- **Server:** satu EC2 (Ubuntu) dengan tiga container (nginx, frontend, backend), folder `/opt/sipinter`. Setiap push ke `main` di-deploy otomatis.
- **Database:** AWS RDS, nama database `sipinter`
- **File:** bucket S3 `sipinter-storage` lewat IAM role EC2.
- **AI:** provider aktif diatur admin di halaman Pengaturan (saat ini OpenRouter, model `nvidia/nemotron-3.5-super-vl:free`).

## Status

Sudah:

- Infrastruktur: frontend/backend terpisah dengan Dockerfile masing-masing, Nginx + HTTPS, Docker Compose produksi, CI/CD GitHub Actions ke EC2 (GHCR + SSH), RDS dengan user least-privilege, S3 lewat IAM role.
- Backend: env validation, error handling, health check, migrasi + seed, autentikasi (login/logout/sesi) dan otorisasi berbasis role, manajemen akun oleh admin (API), ujian/soal/kunci jawaban/lembar jawaban/hasil dengan aturan kepemilikan, impor kunci jawaban dari CSV, upload PDF soal dan lembar jawaban (PDF/ZIP) ke S3, koreksi teks OCR dan nilai dosen per soal, pengaturan AI provider + tes konektivitas, **penilaian otomatis** (OCR + penilaian oleh AI provider di worker latar belakang, antrean di database, bisa dihentikan, log token/biaya di `grading_runs`).
- Frontend: login/logout, Dashboard (ringkasan dari data ujian asli), Ujian (daftar dengan nama dosen untuk admin, tambah, edit, detail dengan upload banyak PDF sekaligus, daftar mahasiswa, kartu "Penilaian otomatis (AI)"), Soal & Kunci Jawaban (CSV atau ekstrak dari PDF soal dengan AI), Penilaian (PDF di samping jawaban, keyakinan OCR, filter "Perlu ditinjau", konfirmasi semua, koreksi OCR, nilai dosen dengan catatan, alasan AI, nilai ulang dengan AI, verifikasi), Rekapitulasi (filter status, verifikasi massal, unduh CSV dan Excel), Kelola Akun dan Data Mahasiswa (admin), Pengaturan (admin: AI provider dan peta konektivitas).

Belum: edit/hapus akun dan mahasiswa dari UI (baru tambah), komponen shadcn/ui, backup database terjadwal, dan format request `anthropic`/`gemini` untuk penilaian (saat ini hanya provider OpenAI-compatible: OpenRouter, OpenAI, self-hosted).
