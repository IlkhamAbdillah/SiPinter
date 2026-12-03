---
layout: default
title: Cara Menjalankan Proyek
---

# Cara Menjalankan SiPinter Secara Lokal

Panduan ini menjalankan seluruh aplikasi di komputer Anda: database PostgreSQL (Docker), backend Express, dan frontend Next.js. Setiap langkah disertai penjelasan **apa yang sebenarnya terjadi**. Gambaran arsitekturnya ada di [Arsitektur Sistem](architecture.html).

## Daftar isi

1. [Prasyarat](#1-prasyarat)
2. [Ringkasan cepat](#2-ringkasan-cepat)
3. [Langkah demi langkah](#3-langkah-demi-langkah)
4. [Mencoba aplikasi](#4-mencoba-aplikasi)
5. [Menjalankan test](#5-menjalankan-test)
6. [Melihat database dengan pgAdmin](#6-melihat-database-dengan-pgadmin)
7. [Menguji API dengan Postman atau curl](#7-menguji-api-dengan-postman-atau-curl)
8. [Daftar perintah](#8-daftar-perintah)
9. [Konfigurasi `backend/.env`](#9-konfigurasi-backendenv)
10. [Mematikan dan mereset](#10-mematikan-dan-mereset)
11. [Troubleshooting](#11-troubleshooting)
12. [Tanpa Docker / memakai AWS RDS](#12-tanpa-docker--memakai-aws-rds)

---

## 1. Prasyarat

| Kebutuhan | Versi | Untuk apa | Cek dengan |
| --- | --- | --- | --- |
| Node.js | 22.13 atau lebih baru | Menjalankan backend, frontend, dan script | `node -v` |
| npm | ikut Node.js | Menginstal dependency | `npm -v` |
| Docker | Docker Desktop atau Docker Engine | Menjalankan PostgreSQL dan S3 mock lokal | `docker --version` |
| Git | – | Mengambil kode | `git --version` |

Di Windows, jalankan proyek dari **WSL2** (Ubuntu) agar perintah dan path sama seperti di panduan ini.

Port yang dipakai:

| Port | Layanan |
| --- | --- |
| `3000` | Frontend Next.js (buka ini di browser) |
| `4000` | Backend Express API |
| `5433` | PostgreSQL di Docker (hanya bisa diakses dari komputer sendiri) |
| `9090` | S3 mock (`adobe/s3mock`) di Docker |

## 2. Ringkasan cepat

Dari folder root repository:

```bash
cp backend/.env.example backend/.env     # 1. buat file konfigurasi
npm install              # 2. instal dependency root, backend, dan frontend
npm run db:up            # 3. nyalakan PostgreSQL + S3 mock di Docker
npm run db:migrate       # 4. buat tabel
npm run db:seed          # 5. isi data contoh
npm run dev              # 6. jalankan API + web
```

Lalu buka <http://localhost:3000> dan login dengan `budi.santoso@example.com` / `sipinter-dev`.

## 3. Langkah demi langkah

### 3.1 Ambil kode

```bash
git clone https://github.com/IlkhamAbdillah/SiPinter.git
cd SiPinter
```

Semua perintah berikutnya dijalankan dari folder root ini (script root meneruskannya ke `backend/` atau `frontend/`).

### 3.2 Buat file `.env`

```bash
cp backend/.env.example backend/.env
```

**Apa yang terjadi:** `backend/.env` berisi konfigurasi yang dibaca backend dan script database: URL database, port API, origin web, durasi sesi, dan URL database test. Nilai default di `backend/.env.example` sudah cocok dengan database Docker lokal, jadi tidak perlu diubah. File `.env` tidak di-commit ke Git (ada di `.gitignore`) karena bisa berisi password.

### 3.3 Instal dependency

```bash
npm install
```

**Apa yang terjadi:** `frontend/` dan `backend/` adalah dua proyek npm terpisah, masing-masing dengan `node_modules` dan `package-lock.json` sendiri (agar bisa di-build sebagai image Docker terpisah). `npm install` di root hanya memasang `concurrently` untuk `npm run dev`, lalu script `postinstall` otomatis menjalankan `npm install` di `backend/` dan `frontend/`. Versi dependency dikunci oleh `package-lock.json` masing-masing agar semua anggota tim memakai versi yang sama.

Menambah dependency harus dari folder proyeknya, mis. `npm install multer --prefix backend` atau `cd frontend && npm install zod`.

### 3.4 Nyalakan database

```bash
npm run db:up
```

**Apa yang terjadi:** menjalankan `docker compose -f docker-compose.dev.yml up -d --wait`.

- Docker mengunduh image `postgres:17-alpine` (hanya pertama kali) lalu membuat container `sipinter-dev-postgres-1` yang berjalan di background.
- Database `sipinter` dibuat dengan user `sipinter` / password `sipinter_dev_password`. Kredensial ini **khusus lokal**.
- Saat volume data pertama kali dibuat, skrip `backend/database/dev/init/01-create-test-database.sql` juga membuat database kedua, `sipinter_test`, khusus untuk test otomatis.
- Data disimpan di Docker volume, jadi tetap ada walau container dimatikan.
- `--wait` membuat perintah menunggu sampai PostgreSQL benar-benar siap (health check `pg_isready`).
- Port hanya dibuka di `127.0.0.1:5433`, sehingga database tidak bisa diakses dari jaringan lain.
- Container kedua, `sipinter-dev-s3-1` (image `adobe/s3mock`), meniru AWS S3 di `127.0.0.1:9090` dengan bucket `sipinter-dev`. Semua upload PDF/ZIP di lokal masuk ke sini, bukan ke AWS. Isinya disimpan di volume `s3-data`. Isi bucket bisa dilihat di <http://localhost:9090/sipinter-dev?list-type=2>.

Cek: `docker ps` harus menampilkan `sipinter-dev-postgres-1` dan `sipinter-dev-s3-1` dengan status `healthy`/`Up`.

### 3.5 Buat tabel (migrasi)

```bash
npm run db:migrate
```

**Apa yang terjadi:** script `backend/src/db/migrate.ts` membaca semua file di `backend/database/migrations/` sesuai urutan nama (`0001_...`, `0002_...`, `0003_...`), lalu:

1. Mengambil *advisory lock*, agar dua proses tidak bisa migrasi bersamaan.
2. Melewati file yang sudah tercatat di tabel `schema_migrations`.
3. Menjalankan setiap file baru di dalam **transaksi**: jika ada error, perubahan file itu dibatalkan seluruhnya.
4. Mencatat nama file dan checksum-nya. Jika file lama diubah setelah diterapkan, migrasi berikutnya akan menolak berjalan.

Output contoh:

```text
Applied migrations:
  0001_initial_schema.sql
  0002_auth_sessions.sql
  0003_question_types_and_sheet_status.sql
  ...
  0009_review_and_confidence.sql
```

Aman dijalankan berulang kali; jika tidak ada migrasi baru, tidak ada yang berubah. Jalankan lagi setiap kali ada file migrasi baru dari anggota tim (mis. setelah `git pull`).

### 3.6 Isi data contoh (seed)

```bash
npm run db:seed
```

**Apa yang terjadi:** script `backend/src/db/seed.ts` menjalankan `backend/database/seeds/0001_dev_data.sql` dalam satu transaksi:

1. **Mengosongkan semua tabel** (`TRUNCATE ... RESTART IDENTITY`), sehingga id kembali mulai dari 1.
2. Mengisi 3 akun, 10 mahasiswa ditambah mahasiswa NIM `01`–`99` (sama seperti di produksi), 3 ujian, 15 soal beserta kunci jawaban, 6 lembar jawaban beserta jawaban dan nilainya.

Karena menghapus data, seed **menolak berjalan** jika `NODE_ENV=production` atau database-nya AWS RDS.

Akun hasil seed (password semuanya `sipinter-dev`):

| Email | Role | Data |
| --- | --- | --- |
| `budi.santoso@example.com` | lecturer | Pemilik ujian 1 (Basis Data) dan 2 (Algoritma) |
| `siti.rahmawati@example.com` | lecturer | Pemilik ujian 3 (Rekayasa Perangkat Lunak) |
| `andi.pratama@example.com` | admin | Bisa melihat semua ujian, mengelola akun, dan membuka halaman Pengaturan |

Akun ini hanya ada di database lokal. Akun untuk aplikasi produksi tercantum di `README.md`.

### 3.7 Jalankan aplikasi

```bash
npm run dev
```

**Apa yang terjadi:** `concurrently` menjalankan dua proses sekaligus di satu terminal. Log-nya diberi label `[api]` (biru) dan `[web]` (hijau).

| Proses | Perintah sebenarnya | Penjelasan |
| --- | --- | --- |
| `[api]` | `tsx watch src/server.ts` di `backend` | Menjalankan Express di port 4000. `tsx` menjalankan TypeScript langsung tanpa build; `watch` me-restart server setiap kali file berubah. Saat start, API memvalidasi isi `.env` dan berhenti dengan pesan jelas jika ada yang salah. |
| `[web]` | `next dev` di `frontend` | Menjalankan Next.js di port 3000 dengan hot reload. Request ke `/api/*` diteruskan (rewrite) ke `http://localhost:4000`. |

Biarkan terminal ini tetap terbuka. Tekan `Ctrl+C` untuk menghentikan keduanya.

Hanya ingin menjalankan salah satunya:

```bash
npm run dev:api    # hanya backend
npm run dev:web    # hanya frontend
```

## 4. Mencoba aplikasi

| Buka | Hasil yang diharapkan |
| --- | --- |
| <http://localhost:3000> | Halaman beranda |
| <http://localhost:3000/login> | Form login. Setelah login, diarahkan ke dashboard |
| <http://localhost:3000/api/health> | `{"data":{"status":"ok"}}`: API hidup |
| <http://localhost:3000/api/health/db> | `{"data":{"status":"ok","database":"up"}}`: API terhubung ke database |
| <http://localhost:3000/api/exams> (setelah login) | Daftar ujian milik user yang login, dalam JSON |
| <http://localhost:3000/exams> (setelah login) | Halaman ujian: tambah ujian, daftar ujian, lalu di halaman tiap ujian upload soal (PDF), kunci jawaban (CSV), dan lembar jawaban (PDF/ZIP) |

**Cara browser mencapai API:** browser selalu memanggil `localhost:3000/api/...`. Next.js meneruskannya ke Express di `localhost:4000`. Karena browser hanya melihat satu origin, cookie sesi tetap aman dan CORS tidak diperlukan.

> **Catatan:** halaman **Ujian**, **Soal & Kunci Jawaban** (`/questions/[examId]`), **Penilaian** (`/answer-sheets/[id]`), **Rekapitulasi** (`/results/[examId]`) dan **Pengaturan** (`/settings`, admin) sudah terhubung ke API, begitu juga Dashboard, **Kelola Akun** (`/users`) dan **Data Mahasiswa** (`/students`) untuk admin. Data seed sudah berisi contoh nilai, jadi halaman Penilaian dan Rekapitulasi bisa dicoba tanpa AI.

### Mencoba penilaian otomatis (AI)

1. Isi `SETTINGS_ENCRYPTION_KEY` di `backend/.env` (`openssl rand -base64 32`), lalu jalankan ulang `npm run dev`. Tanpa ini API key tidak bisa disimpan.
2. Login sebagai `andi.pratama@example.com`, buka **Pengaturan → AI Provider → OpenRouter**, isi API key dan model (mis. `nvidia/nemotron-3.5-super-vl:free`), klik "Ambil daftar model" untuk mengecek, lalu "Jadikan provider aktif". Tab **Konektivitas** menguji database, S3, dan AI provider.
3. Login sebagai dosen pemilik ujian, buka ujian, unggah lembar jawaban, centang mahasiswa di daftar lalu klik "Nilai N lembar terpilih" (atau "Nilai semua yang belum dinilai"). Status per mahasiswa diperbarui otomatis setiap 4 detik; log worker muncul di terminal `[api]`.
4. Buka "Lihat detail" untuk meninjau hasil: tombol "i" menampilkan alasan AI, "Nilai ulang dengan AI" menilai ulang lembar itu saja.

Tanpa database dan S3, pipeline juga bisa dicoba pada satu PDF dengan `npm run grading:try -- --pdf lembar.pdf --key kunci.csv` (API key dari `OPENROUTER_API_KEY` di `backend/.env`).

### Mencoba upload lembar jawaban

Mencoba upload lembar jawaban dengan data seed (mahasiswa NIM `01`–`99` tersedia): buka ujian, lihat kodenya (mis. `basdat2026`), lalu unggah `basdat2026_01.pdf` atau ZIP `basdat2026.zip` berisi `basdat2026_01.pdf`, `basdat2026_02.pdf`, ... Nama file wajib mengikuti pola ini; isinya harus PDF sungguhan.

## 5. Menjalankan test

```bash
npm test             # semua test (unit + integration) di api dan web
npm run lint         # cek gaya & kesalahan umum (ESLint)
npm run typecheck    # cek tipe TypeScript
npm run build        # build produksi api dan web
```

**Apa yang terjadi saat `npm test`:**

- **Unit test** (mis. validasi env, helper auth, API client frontend) berjalan tanpa database.
- **Integration test** memakai database `sipinter_test` dari `TEST_DATABASE_URL`. Sebelum setiap file test, schema database test **dihapus total**, lalu migrasi dan seed dijalankan ulang. Test kemudian memanggil API sungguhan lewat Supertest: login, membuat ujian, mencoba mengakses data dosen lain, dan sebagainya.
- Database development (`sipinter`) **tidak tersentuh** oleh test.
- Jika `TEST_DATABASE_URL` tidak di-set, atau nama database-nya tidak berakhiran `_test`, integration test dilewati (*skipped*), bukan gagal.

Menjalankan satu file test saja:

```bash
npm test --prefix backend -- tests/exams.integration.test.ts
```

## 6. Melihat database dengan pgAdmin

Di pgAdmin: klik kanan **Servers → Register → Server…**

| Tab | Field | Nilai |
| --- | --- | --- |
| General | Name | `SiPinter (local)` |
| Connection | Host name/address | `localhost` |
| | Port | `5433` |
| | Maintenance database | `sipinter` |
| | Username | `sipinter` |
| | Password | `sipinter_dev_password` |
| Parameters | SSL mode | `disable` atau `prefer` |

Tabel ada di **Databases → sipinter → Schemas → public → Tables**. Database `sipinter_test` juga terlihat, tetapi isinya dihapus setiap kali test dijalankan.

Jika pgAdmin berjalan di dalam Docker, pakai host `host.docker.internal`, bukan `localhost`.

## 7. Menguji API dengan Postman atau curl

Dokumentasi lengkap semua endpoint ada di [Dokumentasi API](api.html).

**Konsep penting:** sebagian besar endpoint perlu login. API tidak memakai bearer token; setelah `POST /api/auth/login` berhasil, API mengirim **cookie sesi** (`sipinter_session`). Postman, curl (dengan cookie jar), dan browser mengirim cookie itu kembali secara otomatis di request berikutnya.

### Postman

1. Pastikan `npm run dev` (atau `npm run dev:api`) sedang berjalan.
2. Di **Postman Desktop**: **Import** → `backend/postman/SiPinter.postman_collection.json`.
3. Jalankan **1. Auth → Login (dosen)**. Cookie tersimpan otomatis (lihat tombol **Cookies**).
4. Jalankan request lain, atau klik kanan koleksi → **Run collection**. Folder 0–6 membuat data uji coba lalu menghapusnya lagi.

Saat membuat request sendiri, perhatikan **method**-nya: `/api/auth/login` hanya menerima **POST**. Membukanya di address bar browser (GET) menghasilkan `404 Route GET /api/auth/login not found`.

### curl

```bash
# Login: simpan cookie ke cookies.txt
curl -c cookies.txt -H "Content-Type: application/json" \
  -d '{"email":"budi.santoso@example.com","password":"sipinter-dev"}' \
  http://localhost:4000/api/auth/login

# Panggil endpoint yang butuh login: kirim cookie dari cookies.txt
curl -b cookies.txt http://localhost:4000/api/exams
curl -b cookies.txt http://localhost:4000/api/answer-sheets/1
```

## 8. Daftar perintah

Semua dijalankan dari root repository.

| Perintah | Fungsi |
| --- | --- |
| `npm run dev` | Jalankan API (4000) dan web (3000) bersamaan |
| `npm run dev:api` / `npm run dev:web` | Jalankan salah satunya saja |
| `npm run build` | Build produksi backend dan frontend |
| `npm test` | Semua test |
| `npm run lint` | ESLint backend dan frontend |
| `npm run typecheck` | Cek tipe TypeScript backend dan frontend |
| `npm run db:up` | Nyalakan PostgreSQL dan S3 mock lokal (Docker) |
| `npm run db:down` | Matikan PostgreSQL dan S3 mock lokal, data tetap ada |
| `npm run db:down -- -v` | Matikan **dan hapus seluruh data** lokal |
| `npm run db:migrate` | Terapkan migrasi yang belum dijalankan |
| `npm run db:seed` | Kosongkan tabel dan isi ulang data contoh |
| `npm run user:create -- --name "Nama" --email a@kampus.ac.id --role admin` | Buat akun baru; password ditanyakan tanpa ditampilkan |
| `npm run grading:try -- --pdf lembar.pdf --key kunci.csv` | Uji OCR + penilaian AI pada satu lembar jawaban tanpa database/S3 (model via OpenRouter, butuh `OPENROUTER_API_KEY` di `backend/.env`). `--help` untuk opsi |

## 9. Konfigurasi `backend/.env`

| Variabel | Default | Fungsi |
| --- | --- | --- |
| `NODE_ENV` | `development` | Mode aplikasi. `production` mengaktifkan aturan lebih ketat (TLS database wajib, cookie `Secure`) |
| `SECURE_COOKIES` | `true` di produksi, `false` selainnya | Cookie sesi hanya lewat HTTPS. Set `false` **hanya** untuk deploy sementara lewat HTTP biasa |
| `MIGRATION_DATABASE_URL` | – | Koneksi role pemilik schema, hanya dipakai `db:migrate` (produksi). Jika kosong memakai `DATABASE_URL` |
| `PORT` | `4000` | Port Express API |
| `APP_ORIGIN` | `http://localhost:3000` | Origin web. Request POST/PATCH/DELETE dari origin lain ditolak (proteksi CSRF) |
| `CORS_ORIGINS` | kosong | Origin lain yang boleh memanggil API langsung dari browser. Kosongkan untuk development |
| `SESSION_TTL_HOURS` | `12` | Lama sesi login sebelum harus login ulang |
| `DATABASE_URL` | Postgres Docker lokal | Koneksi database utama |
| `DATABASE_SSL` | `disable` | `disable` (lokal), `require`, atau `verify-full` (AWS RDS) |
| `DATABASE_SSL_CA_PATH` | – | Path CA bundle RDS, wajib untuk `verify-full` |
| `DATABASE_POOL_MAX` | `10` | Jumlah maksimal koneksi database bersamaan |
| `TEST_DATABASE_URL` | database `sipinter_test` lokal | Database untuk integration test; **namanya wajib berakhiran `_test`** karena isinya dihapus |
| `S3_BUCKET` | – (contoh: `sipinter-dev`) | Bucket untuk file upload. Kosong = upload dimatikan (`503 STORAGE_NOT_CONFIGURED`). Wajib di produksi |
| `S3_ENDPOINT` | – (contoh: `http://localhost:9090`) | Alamat S3 mock lokal. **Jangan** diisi di produksi (ditolak) |
| `S3_FORCE_PATH_STYLE` | `false` (contoh: `true`) | Wajib `true` untuk S3 mock |
| `AWS_REGION` | `ap-southeast-1` | Region bucket |
| `AWS_ACCESS_KEY_ID` / `AWS_SECRET_ACCESS_KEY` | – (contoh: `local-dev`) | Hanya untuk S3 mock (nilai bebas). Di EC2 kredensial datang dari IAM role, jangan diisi |
| `UPLOAD_MAX_PDF_MB` / `UPLOAD_MAX_ZIP_MB` | `20` / `100` | Batas ukuran upload |
| `SETTINGS_ENCRYPTION_KEY` | – | 32 byte acak, base64 (`openssl rand -base64 32`). Mengenkripsi API key AI provider yang disimpan dari halaman Pengaturan. Kosong = API key tidak bisa disimpan (`503`). Jika diganti, API key tersimpan harus diisi ulang |
| `GRADING_ENABLED` | `true` | Worker penilaian otomatis (AI) di proses backend. `false` = lembar di antrean tidak diproses |
| `GRADING_CONCURRENCY` | `1` | Jumlah lembar yang dinilai bersamaan. Model gratis punya batas request, jadi biarkan `1` |
| `GRADING_AI_TIMEOUT_SECONDS` | `180` | Batas waktu satu panggilan model (satu halaman / satu kelompok soal) |
| `GRADING_PDF_DPI` / `GRADING_MAX_PAGES` | `150` / `20` | Resolusi gambar halaman yang dikirim ke AI / batas halaman per lembar |
| `GRADING_DENY_DATA_COLLECTION` | `false` | OpenRouter: hanya provider yang tidak menyimpan/melatih dengan data. Kebanyakan model `:free` tidak punya provider seperti itu |
| `OPENROUTER_API_KEY` | – | Hanya untuk skrip `npm run grading:try` di laptop. Server tidak membacanya (API key aplikasi diisi di halaman Pengaturan) |
| `API_INTERNAL_URL` | `http://localhost:4000` | Alamat API yang dipakai Next.js dari sisi server. Set di environment atau `frontend/.env.local`, bukan di `backend/.env` |

Jangan pernah meng-commit `.env` atau menaruh password asli di `.env.example`. Konfigurasi produksi di EC2 memakai `.env.production`; lihat [Deployment ke EC2](deployment.html).

## 10. Mematikan dan mereset

| Ingin… | Lakukan |
| --- | --- |
| Menghentikan API & web | `Ctrl+C` di terminal `npm run dev` |
| Mematikan database (data tetap) | `npm run db:down` |
| Mengembalikan data ke kondisi awal | `npm run db:seed` |
| Menghapus database sepenuhnya dan mulai dari nol | `npm run db:down -- -v`, lalu `npm run db:up`, `npm run db:migrate`, `npm run db:seed` |

## 11. Troubleshooting

| Gejala | Penyebab & solusi |
| --- | --- |
| `Invalid environment configuration` saat API start | Ada variabel `.env` yang salah atau hilang. Pesan error menyebut variabelnya; bandingkan dengan `backend/.env.example` |
| `ECONNREFUSED 127.0.0.1:5433` / `/api/health/db` mengembalikan `503` | Database belum menyala. Jalankan `npm run db:up`, cek `docker ps` |
| `relation "users" does not exist` | Migrasi belum dijalankan: `npm run db:migrate` |
| Login gagal dengan akun seed | Seed belum dijalankan atau data sudah diubah: `npm run db:seed` |
| `EADDRINUSE: address already in use :::4000` (atau `3000`) | Port sudah dipakai proses lain, mungkin `npm run dev` yang masih berjalan di terminal lain. Hentikan proses itu |
| Port `5433` sudah dipakai | Set `DEV_DB_PORT=5434` saat `npm run db:up`, lalu sesuaikan port di `DATABASE_URL` dan `TEST_DATABASE_URL` |
| `404 Route GET /api/auth/login not found` | Login harus memakai method **POST**, bukan membuka URL di browser |
| `401 UNAUTHENTICATED` di Postman | Login dulu, dan pakai host yang sama (`localhost`, bukan `127.0.0.1`). Sesi berlaku 12 jam |
| `403 INVALID_ORIGIN` | Header `Origin` request tidak sama dengan `APP_ORIGIN`. Hapus header itu atau isi `http://localhost:3000` |
| Integration test *skipped* | `TEST_DATABASE_URL` tidak di-set, atau nama database tidak berakhiran `_test` |
| `database "sipinter_test" does not exist` | Volume Docker dibuat sebelum skrip init ditambahkan. Jalankan `docker exec sipinter-dev-postgres-1 psql -U sipinter -c "CREATE DATABASE sipinter_test"` |
| `Migration ... was modified after it was applied` | File migrasi lama diubah. Kembalikan isinya, lalu buat perubahan di file migrasi baru |
| Upload menjawab `503 STORAGE_NOT_CONFIGURED` | `S3_BUCKET` belum ada di `backend/.env`. Salin bagian *File storage* dari `backend/.env.example`, lalu restart API |
| Upload menjawab `502 STORAGE_UNAVAILABLE` | S3 mock belum menyala (`npm run db:up`, cek `docker ps`) atau `S3_ENDPOINT` salah. Detail ada di log API |
| Upload lembar jawaban ditolak `INVALID_FILENAME` / `EXAM_CODE_MISMATCH` | Nama file harus `<kode>_<NIM>.pdf` atau `<kode>.zip` dengan kode ujian yang sama persis |
| Menyimpan API key di Pengaturan menjawab `503 SETTINGS_ENCRYPTION_NOT_CONFIGURED` | `SETTINGS_ENCRYPTION_KEY` belum diisi di `backend/.env`. Isi lalu restart API |
| Tombol penilaian AI nonaktif / `409 AI_PROVIDER_NOT_CONFIGURED` | Belum ada provider aktif. Admin mengaturnya di **Pengaturan → AI Provider** |
| `409 EXAM_HAS_NO_ANSWER_KEY` | Ada soal tanpa kunci jawaban. Unggah CSV kunci jawaban lengkap |
| Lembar gagal dinilai (`AI_RATE_LIMITED`, `AI_TIMEOUT`, `AI_INVALID_OUTPUT`, ...) | Pesan di daftar mahasiswa menjelaskan sebabnya. Model gratis punya batas request; tunggu sebentar lalu nilai ulang lembar yang gagal. Daftar lengkap kode: [Dokumentasi API](api.html#penilaian-otomatis-ai) |
| Lembar gagal dengan `NO_ANSWERS_FOUND` | Tidak ada satu pun jawaban yang terbaca. Periksa apakah PDF-nya benar, lalu nilai ulang |

## 12. Tanpa Docker / memakai AWS RDS

Docker hanya dipakai untuk menyediakan PostgreSQL lokal. Alternatifnya:

- **PostgreSQL langsung di WSL/Linux** (`sudo apt install postgresql`): buat database `sipinter` dan `sipinter_test`, lalu sesuaikan `DATABASE_URL` dan `TEST_DATABASE_URL` di `backend/.env`. Lewati `npm run db:up`.
- **AWS RDS**: bisa, tetapi perhatikan:
  - Pakai database terpisah untuk test (nama berakhiran `_test`), karena test menghapus seluruh isinya.
  - RDS sebaiknya tidak publik. Akses dari laptop lewat SSH tunnel melalui EC2: `ssh -i key.pem -N -L 5434:<endpoint-rds>:5432 ec2-user@<ip-ec2>`, lalu pakai `localhost:5434` dengan `DATABASE_SSL=require`.
  - Jika terhubung langsung ke endpoint RDS, pakai `DATABASE_SSL=verify-full` dan `DATABASE_SSL_CA_PATH`.
  - `db:seed` ditolak untuk host RDS kecuali `ALLOW_RDS_SEED=true`. Hanya lakukan itu pada database yang boleh dihapus. Lewat SSH tunnel, host terlihat sebagai `localhost`, sehingga pengaman ini **tidak aktif**.
  - Migrasi dijalankan dengan user pemilik schema (master); aplikasi memakai user least-privilege (`backend/database/scripts/create-app-user.sql`). Detailnya di bagian "AWS RDS" pada `README.md`.

Untuk development sehari-hari, database lokal lebih cepat, gratis, dan aman untuk dihapus. RDS dipakai untuk aplikasi yang di-deploy.

[Kembali ke beranda](../index.html)
