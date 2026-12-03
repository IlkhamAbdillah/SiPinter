---
layout: default
title: Arsitektur Sistem
---

# Arsitektur Sistem SiPinter

SiPinter (**Sistem Koreksi Jawaban Otomatis**) membantu dosen mengoreksi lembar jawaban ujian mahasiswa. Dosen mengunggah PDF hasil scan lembar jawaban; sistem membaca tulisan tangan (OCR), menilai setiap jawaban sesuai kunci jawaban, lalu dosen meninjau dan memverifikasi hasilnya.

Dokumen ini menjelaskan arsitektur target, struktur repository, dan apa saja yang **sudah** maupun **belum** diimplementasikan. Cara menjalankan proyek ada di [Cara Menjalankan Proyek](how-to-run.html); detail setiap endpoint ada di [Dokumentasi API](api.html).

## Daftar isi

1. [Gambaran umum](#1-gambaran-umum)
2. [Komponen sistem](#2-komponen-sistem)
3. [Alur komunikasi data](#3-alur-komunikasi-data)
4. [Pipeline AI](#4-pipeline-ai)
5. [Struktur repository](#5-struktur-repository)
6. [Backend (Express.js)](#6-backend-expressjs)
7. [Frontend (Next.js)](#7-frontend-nextjs)
8. [Database (PostgreSQL)](#8-database-postgresql)
9. [Keamanan](#9-keamanan)
10. [Deployment](#10-deployment)
11. [Status implementasi](#11-status-implementasi)

---

## 1. Gambaran umum

![Arsitektur Sistem SiPinter](images/arsitektur-sistem.png)

Ringkasnya:

```text
 Dosen (browser)
      │ HTTPS
      ▼
 ┌──────────────┐        ┌──────────── AWS EC2 ────────────┐        ┌──────────────────────┐
 │  Frontend    │ /api/* │  ┌──────────────────┐           │  HTTP  │ AI provider (LLM     │
 │  Next.js     │───────▶│  │ Backend          │───────────┼───────▶│ vision): Ollama/vLLM │
 │  + React     │◀───────│  │ Express.js       │◀──────────┼────────│ lokal, Claude,       │
 └──────────────┘        │  └──────┬───────┬───┘           │        │ OpenAI, Gemini       │
                         └─────────┼───────┼───────────────┘        └──────────────────────┘
                                   │       │ simpan/ambil PDF
                     query/update  ▼       ▼
                    ┌──────────────────┐ ┌──────────────────┐
                    │ AWS RDS          │ │ AWS S3           │
                    │ PostgreSQL       │ │ File storage     │
                    └──────────────────┘ └──────────────────┘
```

Prinsip utama:

- **Browser hanya berbicara dengan satu origin.** Semua request `/api/*` diteruskan ke Express (oleh Next.js saat development, oleh Nginx saat produksi). Frontend tidak pernah terhubung langsung ke database, S3, atau AI provider.
- **Backend adalah satu-satunya pemilik aturan bisnis**: autentikasi, otorisasi, validasi input, dan seluruh akses database.
- **Nilai dihitung di server**: backend mengirim lembar jawaban ke AI provider aktif untuk OCR dan penilaian; nilai tidak pernah dikirim dari browser.
- **Tidak ada AI service terpisah.** OCR dan penilaian dikerjakan satu model vision-language (lewat OpenRouter) yang dipanggil langsung oleh backend. Pemanggilannya berjalan di latar belakang (worker di proses backend, antrean di tabel `answer_sheets`) agar request API tetap cepat.

## 2. Komponen sistem

| Komponen | Teknologi | Tanggung jawab | Status |
| --- | --- | --- | --- |
| **Frontend** | Next.js (App Router), React, TypeScript, Tailwind CSS, shadcn/ui | Antarmuka dosen: upload PDF, melihat progres, meninjau hasil koreksi | Sebagian (login/logout, halaman Ujian dengan upload, Penilaian dengan koreksi OCR dan nilai dosen, Rekapitulasi + unduh CSV; dashboard masih placeholder) |
| **Backend** | Express.js, TypeScript, Zod, `pg` | REST API, autentikasi, pengelolaan data, manajemen pekerjaan koreksi | Sudah (auth, user, ujian, soal, impor kunci CSV, upload file, lembar jawaban, hasil, penilaian otomatis, pengaturan AI) |
| **AI provider** | Model vision-language lewat API: OpenRouter, OpenAI, lokal (Ollama/vLLM, OpenAI-compatible); Claude dan Gemini baru bisa diatur, belum dipakai menilai | Membaca jawaban dari gambar lembar jawaban (OCR) dan menilai jawaban terhadap kunci | **Sudah** (pengaturan di halaman Pengaturan, tombol "Penilaian otomatis" di halaman ujian) |
| **File storage** | AWS S3 (lokal: `adobe/s3mock`) | Menyimpan PDF soal dan lembar jawaban (nanti juga hasil proses: gambar, log) | Sudah (PDF soal & lembar jawaban) |
| **Database** | PostgreSQL di AWS RDS (lokal: Docker) | Data pengguna, metadata pekerjaan koreksi, hasil penilaian dan laporan | Sudah (skema, migrasi, seed) |
| **Reverse proxy** | Nginx (container) | Routing `/api/*` ke Express dan sisanya ke Next.js di produksi | Sudah (HTTPS aktif; HTTP dialihkan ke HTTPS) |

Model yang dipakai saat ini: **`nvidia/nemotron-3.5-super-vl:free`** lewat **OpenRouter**. Satu model mengerjakan OCR tulisan tangan sekaligus penilaian, sehingga tidak perlu AI service Python terpisah. Provider dan model bisa diganti dari halaman Pengaturan tanpa mengubah kode.

## 3. Alur komunikasi data

| # | Langkah | Status |
| --- | --- | --- |
| 1 | Dosen membuat ujian (judul, kode, format soal), mengunggah PDF soal, kunci jawaban (CSV dari template), dan lembar jawaban (PDF/ZIP) melalui frontend. | **Sudah** |
| 2 | Backend menyimpan metadata di PostgreSQL dan file PDF di S3. | **Sudah** (`POST /api/exams/:examId/answer-sheets/upload`) |
| 3 | Dosen menekan "Nilai N lembar" (bisa sebagian dulu untuk uji coba). Worker backend mengubah halaman PDF menjadi gambar (pdf.js) dan mengirimnya, bersama daftar soal, ke AI provider aktif. | **Sudah** (`POST /api/exams/:examId/grading`) |
| 4 | Model membaca jawaban mahasiswa (OCR, tanpa kunci jawaban). Pilihan ganda dinilai di kode; isian/uraian dinilai model (skor, kemiripan, alasan). | **Sudah** |
| 5 | Backend menyimpan jawaban dan skor di PostgreSQL (`answers`, `scores`, `grading_runs`). | **Sudah** |
| 6 | Frontend menampilkan hasil koreksi; dosen meninjau dan menandai lembar jawaban `verified`. | **Sudah** (halaman Penilaian) |

Status lembar jawaban (`verification_status`):

```text
 dibuat ──▶ pending ──(AI menilai, score terisi)──▶ dosen meninjau ──▶ verified
                ▲                                                         │
                └─────────────── dosen membuka kembali ───────────────────┘
```

Lembar jawaban hanya bisa `verified` jika sudah memiliki nilai.

## 4. Pipeline AI

Berjalan di backend (`backend/src/modules/grading/`), memakai provider aktif dari halaman Pengaturan. Detail endpoint dan kode error: [Dokumentasi API](api.html#penilaian-otomatis-ai).

```text
PDF (dari S3) ─▶ PDF → gambar ─▶ AI provider (model vision-language) ─▶ Simpan
                 per halaman      • OCR: teks jawaban tiap soal          • answers.student_answer_text
                                  • penilaian per tipe soal:             • answers.score (0–1), similarity
                                    pilihan ganda, isian, uraian         • scores (nilai lembar)
```

Tipe soal diambil dari `question_type` di database: `multiple_choice`, `short_answer`, atau `essay` (dijaga `CHECK` constraint di migrasi `0003`). Pilihan ganda, jawaban kosong, dan isian yang sama persis dengan kunci dinilai langsung di kode; isian lain dan uraian dinilai oleh model. Teks yang sudah dikoreksi dosen tidak ditimpa OCR dan nilai dosen (`lecturer_score`) tidak pernah diubah.

## 5. Struktur repository

Repository dibagi menjadi **dua proyek npm yang berdiri sendiri**, `frontend/` dan `backend/`. Masing-masing punya `package.json`, `package-lock.json`, dan `Dockerfile` sendiri, sehingga bisa di-build dan di-deploy sebagai container terpisah. `package.json` di root hanya berisi script pembantu untuk development lokal.

```text
SiPinter/
├── frontend/                         # Next.js (App Router) → image sipinter-frontend
│   ├── Dockerfile                    # Multi-stage, output standalone Next.js
│   ├── package.json / package-lock.json
│   └── src/
│       ├── app/                      # Routing App Router
│       │   ├── (public)/             # Halaman publik (beranda)
│       │   ├── (auth)/               # login, register (info: akun dibuat admin)
│       │   └── (dashboard)/          # dashboard, exams, questions, answer-sheets, results
│       ├── components/               # ui/ (shadcn), layout/ (sidebar), shared/
│       ├── features/                 # Kode per fitur: auth, exams, questions, answer-sheets, ...
│       ├── config/                   # Konfigurasi situs
│       └── lib/                      # api-client.ts (satu-satunya pintu ke API), utils
│
├── backend/                          # Express.js + TypeScript → image sipinter-backend
│   ├── Dockerfile                    # Multi-stage: build tsc, runtime hanya dependency produksi
│   ├── package.json / package-lock.json
│   ├── .env.example                  # Konfigurasi development (salin ke backend/.env)
│   ├── src/
│   │   ├── app.ts                    # Merangkai middleware dan routes
│   │   ├── server.ts                 # Titik masuk: baca env, buat pool DB, listen
│   │   ├── config/                   # env.ts (validasi env), database.ts (pool, transaksi)
│   │   ├── middlewares/              # auth, validate, origin-check, error-handler
│   │   ├── lib/                      # http-error, cookies, rate-limiter, pg-errors, schemas, storage (S3), upload, zip
│   │   ├── modules/                  # Satu folder per domain (lihat bagian 6)
│   │   └── db/                       # Runner migrasi & seed, CLI pembuatan user
│   ├── database/
│   │   ├── migrations/               # 0001_*.sql, ... (berurutan, tidak diubah setelah diterapkan)
│   │   ├── seeds/                    # Data contoh development/test
│   │   ├── dev/init/                 # Skrip awal container Postgres lokal (membuat sipinter_test)
│   │   └── scripts/                  # create-app-user.sql (user DB least-privilege untuk RDS)
│   ├── tests/                        # Unit + integration test (Vitest, Supertest)
│   └── postman/                      # Koleksi Postman
│
├── docs/                             # Situs dokumentasi (GitHub Pages / Jekyll)
├── .github/workflows/
│   ├── ci-cd.yml                     # Lint/test/build → push image ke GHCR → deploy ke EC2
│   └── docs.yml                      # Publikasi docs/ ke GitHub Pages
├── docker-compose.yml                # Stack PRODUKSI di EC2: nginx (image resmi) + frontend + backend
├── docker-compose.dev.yml            # PostgreSQL + S3 mock lokal, khusus development
├── .env.production.example           # Contoh konfigurasi backend produksi (placeholder saja)
├── package.json                      # Script pembantu development (dev, test, db:*)
└── README.md
```

Folder bertanda *(rencana)* belum dibuat. Migrasi SQL berada di dalam `backend/` agar ikut masuk ke image backend dan bisa dijalankan saat deploy.

## 6. Backend (Express.js)

### Modul

Kode dikelompokkan per domain di `backend/src/modules/`:

| Modul | Isi |
| --- | --- |
| `health` | Cek API hidup dan koneksi database |
| `auth` | Login, sesi, hashing password |
| `users` | Manajemen akun (admin saja) |
| `students` | Daftar mahasiswa (baca saja) |
| `exams` | CRUD ujian (kode, format soal) + aturan kepemilikan + PDF soal |
| `questions` | CRUD soal + kunci jawaban + bobot |
| `answer-key` | Template dan impor kunci jawaban dari CSV |
| `answer-sheets` | Lembar jawaban, upload PDF/ZIP ke S3, jawaban, nilai, verifikasi |
| `settings` | Khusus admin: pengaturan AI provider (API key terenkripsi AES-256-GCM lewat `lib/secret-box.ts`) dan tes konektivitas database, S3, AI provider |

File upload: `lib/upload.ts` menulis body `multipart/form-data` ke folder sementara (tidak ditahan di RAM) dan mengecek jenis file dari isinya; `lib/zip.ts` membongkar ZIP dengan batas jumlah dan ukuran (proteksi zip bomb); `lib/storage.ts` adalah antarmuka `FileStorage` dengan implementasi `S3Storage` (produksi dan S3 mock lokal) dan `InMemoryStorage` (test). Upload ke S3 dulu, lalu transaksi database; jika database gagal, object S3 dihapus lagi.

Daftar endpoint, body, contoh respons, dan kode error setiap modul ada di [Dokumentasi API](api.html).

### Lapisan di dalam modul

Setiap modul memakai lapisan berikut, hanya bila memang dibutuhkan:

| File | Tugas |
| --- | --- |
| `*.routes.ts` | Mendefinisikan endpoint, memasang middleware, memanggil service/repository, membentuk respons |
| `*.schema.ts` | Skema Zod untuk validasi body, parameter path, dan query |
| `*.service.ts` | Aturan bisnis: cek akses, transaksi, menerjemahkan error database menjadi error HTTP |
| `*.repository.ts` | Query SQL berparameter (`$1`, `$2`, ...) dengan `pg`, tanpa ORM |
| `*.types.ts` | Tipe TypeScript dan daftar nilai yang diizinkan |

### Perjalanan satu request

Contoh `POST /api/exams/1/questions`:

```text
request
  │
  ├─ helmet ............... header keamanan HTTP
  ├─ cors ................. hanya jika CORS_ORIGINS diisi
  ├─ originCheck .......... tolak POST/PATCH/DELETE dari origin asing (CSRF)
  ├─ express.json ......... parse body JSON (maks. 1 MB)
  ├─ requireAuth .......... baca cookie sesi → cari di tabel sessions → res.locals.user (atau 401)
  ├─ validate ............. cek params & body dengan Zod (atau 400 VALIDATION_ERROR)
  ├─ handler
  │    ├─ getAccessibleExam ... ujian ada & milik user (atau admin)? jika tidak → 404
  │    └─ createQuestion ...... transaksi: INSERT soal + INSERT kunci jawaban
  └─ errorHandler ......... semua error → { "error": { code, message } }, tanpa detail SQL
```

Format respons dan daftar kode error: [Dokumentasi API › Dasar](api.html#dasar).

## 7. Frontend (Next.js)

- **App Router dengan route group**: `(public)`, `(auth)`, `(dashboard)`. Layout `(dashboard)` memanggil `getCurrentUser()` di server; jika belum login, pengguna diarahkan ke `/login`.
- **`lib/api-client.ts`** adalah satu-satunya tempat frontend memanggil API. Di browser, request menuju origin yang sama (`/api/...`); di server (Server Components), request langsung ke `API_INTERNAL_URL`.
- **`features/<nama>/`** berisi komponen, skema, dan tipe khusus fitur tersebut, agar halaman di `app/` tetap tipis.
- **Rewrite** di `next.config.ts` meneruskan `/api/*` ke Express saat development, sehingga cookie sesi tetap first-party dan CORS tidak diperlukan.

Halaman login/logout, ujian, soal, penilaian, rekapitulasi, dan pengaturan sudah terhubung ke API. Dashboard masih menampilkan data contoh.

## 8. Database (PostgreSQL)

### Relasi tabel

```text
users (dosen/admin) 1 ──< exams 1 ──< questions 1 ──1 answer_keys
         │                  │              │
         │                  │              └──< answers >── answer_sheets
         │                  └──< answer_sheets >── students
         │                              │
         │                              └── 1 : 1 ── scores
         └──< sessions
```

| Tabel | Isi | Relasi penting |
| --- | --- | --- |
| `users` | Akun dosen dan admin (password berupa hash scrypt) | `role` ∈ `lecturer`, `admin` |
| `sessions` | Sesi login (hanya hash SHA-256 token) | milik satu `users` |
| `students` | Data mahasiswa (NIM sebagai `student_id`) | mahasiswa **tidak** login |
| `exams` | Ujian | milik satu dosen |
| `questions` | Soal | nomor soal unik per ujian |
| `answer_keys` | Kunci jawaban + kata kunci | satu per soal |
| `answer_sheets` | Lembar jawaban satu mahasiswa untuk satu ujian | unik per (ujian, mahasiswa); `file_path` = lokasi PDF |
| `answers` | Jawaban per soal | unik per (lembar jawaban, soal) |
| `scores` | Nilai akhir 0–100 | satu per lembar jawaban |

Semua foreign key memakai `ON DELETE CASCADE`: menghapus ujian ikut menghapus soal, kunci, lembar jawaban, jawaban, dan nilainya.

### Migrasi dan seed

| File | Isi |
| --- | --- |
| `backend/database/migrations/0001_initial_schema.sql` | Skema awal semua tabel, constraint, dan index |
| `backend/database/migrations/0002_auth_sessions.sql` | Constraint role & email, tabel `sessions` |
| `backend/database/migrations/0003_question_types_and_sheet_status.sql` | Nilai yang diizinkan untuk `question_type` dan `verification_status` |
| `backend/database/migrations/0004_exam_code_and_files.sql` | Kode ujian, tipe soal yang dicentang, bobot soal (`points`), metadata file soal dan lembar jawaban di S3 |
| `backend/database/migrations/0005_answer_scores_and_corrections.sql` | Skor per jawaban (`answers.score`, 0–1) dan koreksi OCR oleh dosen (`original_answer_text`, `corrected_at`) |
| `backend/database/migrations/0006_lecturer_scores.sql` | Nilai dosen per jawaban (`lecturer_score`, `lecturer_scored_at`) dan kemiripan semantik dari pipeline (`similarity`) |
| `backend/database/migrations/0007_ai_provider_settings.sql` | Tabel `ai_provider_settings` (provider, model, base URL, API key terenkripsi, provider aktif) |
| `backend/database/seeds/0001_dev_data.sql` | 3 akun, 10 mahasiswa, 3 ujian, 15 soal + kunci, 6 lembar jawaban + jawaban + nilai |

- Migrasi dijalankan berurutan, masing-masing dalam satu transaksi, dan dicatat di tabel `schema_migrations` beserta checksum. **File migrasi yang sudah diterapkan tidak boleh diubah**; perubahan skema selalu lewat file baru.
- Seed mengosongkan tabel lalu mengisi ulang data contoh, dan menolak berjalan di produksi atau di AWS RDS.

## 9. Keamanan

| Aspek | Implementasi |
| --- | --- |
| Password | Hash **scrypt** (bawaan Node.js) dengan salt acak; hash tidak pernah dikirim ke client |
| Sesi | Token acak 256-bit di cookie `HttpOnly`, `SameSite=Lax` (produksi: `Secure` + prefix `__Host-`); database hanya menyimpan hash token; kedaluwarsa 12 jam; logout menghapus sesi di server |
| Otorisasi | Dicek di API untuk setiap request: `requireAuth`, `requireRole`, dan cek kepemilikan ujian. Data milik dosen lain dijawab `404` |
| CSRF | `SameSite=Lax` + cek header `Origin` + hanya menerima body JSON |
| Brute force | Batas percobaan login per IP dan per (IP, email) |
| SQL injection | Semua query berparameter; tidak ada penggabungan string dari input pengguna |
| Validasi | Semua input divalidasi Zod di server |
| Kebocoran error | Error tak terduga hanya `500 INTERNAL_ERROR`; detail hanya di log server |
| Secret | Tidak di-commit; `backend/.env.example` dan `.env.production.example` hanya berisi placeholder. Secret deploy disimpan di GitHub Actions secrets |
| Database | User aplikasi least-privilege (`backend/database/scripts/create-app-user.sql`), TLS `verify-full` ke RDS, RDS di subnet privat |
| AI provider | API key disimpan terenkripsi (AES-256-GCM); base URL ke alamat link-local (metadata EC2) ditolak; isi respons error provider tidak diteruskan ke browser |

## 10. Deployment

```text
                       ┌──────────────────────── EC2 (Docker Compose) ────────────────────────┐
Internet ─HTTP(S):80──▶│ nginx ─┬─ /      ─▶ frontend (Next.js :3000) ─┐ API_INTERNAL_URL     │
                       │        └─ /api/* ─▶ backend  (Express :4000) ◀┘ http://backend:4000  │
                       └──────────────────────────────────┬───────────────────────────────────┘
                                                          ├──▶ AWS RDS (subnet privat, TLS verify-full)
                                                          └──▶ AWS S3 (IAM role EC2, bucket privat)
```

- Tiga container terpisah: `nginx`, `frontend`, `backend` (`docker-compose.yml`). Nginx memakai image resmi `nginx:alpine`; konfigurasinya (`nginx/conf.d/`) dan sertifikat Let's Encrypt hanya ada di server, tidak di repository. Hanya Nginx yang membuka port ke luar; frontend dan backend hanya bisa diakses di jaringan internal Docker.
- **PostgreSQL tidak dijalankan sebagai container di produksi**; memakai AWS RDS. `docker-compose.dev.yml` hanya untuk database lokal saat development.
- **CI/CD** (`.github/workflows/ci-cd.yml`): setiap push ke branch mana pun dan setiap pull request ke `main` menjalankan lint, typecheck, test (dengan PostgreSQL service), dan build. Setiap push ke `main` juga mem-build image backend dan frontend di GitHub Actions, push ke GitHub Container Registry (`ghcr.io`) dengan tag commit SHA, lalu SSH ke EC2: `docker compose pull`, jalankan migrasi, `docker compose up -d`, lalu reload nginx. Image di-build di GitHub, bukan di EC2, karena build Next.js terlalu berat untuk instance free tier.
- Konfigurasi development dan produksi dipisah: `backend/.env` untuk lokal, `.env.production` di server (`NODE_ENV=production` mewajibkan TLS database dan `APP_ORIGIN`).

Langkah menyiapkan EC2 dan secret GitHub: [Deployment ke EC2](deployment.html).

## 11. Status implementasi

| Fase | Isi | Status |
| --- | --- | --- |
| 1 | Fondasi repository (frontend/backend terpisah, TypeScript, lint, test) | Selesai |
| 2 | Integrasi database (pool `pg`, TLS RDS, user least-privilege) | Selesai |
| 3 | Manajemen skema (migrasi, seed) | Selesai |
| 4 | Fondasi API (env, error handling, health check) | Selesai |
| 5 | Autentikasi & otorisasi | Selesai |
| 6 | API inti: ujian, soal, kunci jawaban, lembar jawaban, hasil, upload S3 | Selesai |
| 7 | Fondasi frontend (layout, API client, login) | Sebagian |
| 8 | Fitur frontend (ujian, soal, lembar jawaban, hasil) | Sebagian (Ujian, Soal, Penilaian, dan Rekapitulasi selesai; dashboard masih data contoh, manajemen akun belum ada) |
| – | Penilaian otomatis (backend → AI provider) | Selesai (OpenRouter, OpenAI, self-hosted) |
| 9 | Integration & end-to-end testing | Sebagian (integration test di CI; end-to-end masih manual, UAT belum) |
| 10 | Deployment (Docker, Nginx, CI/CD ke EC2, HTTPS, backup) | Sebagian (Docker, Nginx, CI/CD, dan HTTPS sudah; backup belum) |

[Kembali ke beranda](../index.html)
