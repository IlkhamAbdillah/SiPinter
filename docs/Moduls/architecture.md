---
layout: default
title: Arsitektur Sistem
---

# Arsitektur Sistem SiPinter

SiPinter (**Sistem Koreksi Jawaban Otomatis**) membantu dosen mengoreksi lembar jawaban ujian mahasiswa. Dosen mengunggah PDF hasil scan lembar jawaban; sistem membaca tulisan tangan (OCR), menilai setiap jawaban sesuai kunci jawaban, lalu dosen meninjau dan memverifikasi hasilnya.

Aplikasi berjalan di https://sipinter.ilkham.my.id. Dokumen ini menjelaskan arsitektur, struktur repository, dan apa saja yang **sudah** maupun **belum** diimplementasikan. Cara menjalankan proyek ada di [Cara Menjalankan Proyek](how-to-run.html); detail setiap endpoint ada di [Dokumentasi API](api.html).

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
 │  Frontend    │ /api/* │  ┌──────────────────┐           │ HTTPS  │ AI provider (LLM     │
 │  Next.js     │───────▶│  │ Backend          │───────────┼───────▶│ vision): OpenRouter, │
 │  + React     │◀───────│  │ Express.js       │◀──────────┼────────│ OpenAI, self-hosted  │
 └──────────────┘        │  └──────┬───────┬───┘           │        │ (OpenAI-compatible)  │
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
| **Frontend** | Next.js (App Router), React, TypeScript, Tailwind CSS, shadcn/ui | Antarmuka dosen: upload PDF, menjalankan dan memantau penilaian AI, meninjau hasil koreksi | **Sudah** (login/logout, Ujian dengan upload dan penilaian AI, Soal & Kunci Jawaban, Penilaian dengan koreksi OCR, nilai dosen dan nilai ulang AI, Rekapitulasi + verifikasi massal + unduh CSV/Excel, Dashboard, Kelola Akun, Data Mahasiswa, Pengaturan admin) |
| **Backend** | Express.js, TypeScript, Zod, `pg` | REST API, autentikasi, pengelolaan data, antrean dan worker penilaian | **Sudah** (auth, user, ujian, soal, impor kunci CSV, upload file, lembar jawaban, hasil, pengaturan, penilaian otomatis) |
| **AI provider** | Model vision-language lewat API: OpenRouter, OpenAI, lokal (Ollama/vLLM, OpenAI-compatible); Claude dan Gemini baru bisa diatur, belum dipakai menilai | Membaca jawaban dari gambar lembar jawaban (OCR) dan menilai jawaban terhadap kunci | **Sudah** (pengaturan di halaman Pengaturan, tombol "Penilaian otomatis" di halaman ujian) |
| **File storage** | AWS S3 (lokal: `adobe/s3mock`) | Menyimpan PDF soal dan lembar jawaban (gambar halaman untuk AI dibuat di memori, tidak disimpan) | Sudah |
| **Database** | PostgreSQL di AWS RDS (lokal: Docker) | Data pengguna, metadata pekerjaan koreksi, hasil penilaian dan laporan | Sudah (skema, migrasi, seed) |
| **Reverse proxy** | Nginx (container) | Routing `/api/*` ke Express dan sisanya ke Next.js di produksi, TLS | Sudah (HTTPS Let's Encrypt) |

Model yang dipakai saat ini: **`nvidia/nemotron-3.5-super-vl:free`** lewat **OpenRouter**. Satu model mengerjakan OCR tulisan tangan sekaligus penilaian, sehingga tidak perlu AI service Python terpisah. Provider dan model bisa diganti dari halaman Pengaturan tanpa mengubah kode.

## 3. Alur komunikasi data

| # | Langkah | Status |
| --- | --- | --- |
| 1 | Dosen membuat ujian (judul, kode, format soal), mengunggah PDF soal, kunci jawaban (CSV dari template), dan lembar jawaban (PDF/ZIP) melalui frontend. | **Sudah** |
| 2 | Backend menyimpan metadata di PostgreSQL dan file PDF di S3. | **Sudah** (`POST /api/exams/:examId/answer-sheets/upload`) |
| 3 | Dosen mencentang lembar lalu menekan "Nilai N lembar terpilih", atau "Nilai semua yang belum dinilai" (dari halaman Penilaian juga bisa "Nilai ulang dengan AI" untuk satu lembar). Worker backend mengubah halaman PDF menjadi gambar (pdf.js) dan mengirimnya, bersama daftar soal, ke AI provider aktif. | **Sudah** (`POST /api/exams/:examId/grading`) |
| 4 | Model membaca jawaban mahasiswa (OCR, tanpa kunci jawaban). Pilihan ganda dinilai di kode; isian/uraian dinilai model (skor, kemiripan, alasan). | **Sudah** |
| 5 | Backend menyimpan jawaban dan skor di PostgreSQL (`answers`, `scores`, `grading_runs`). | **Sudah** |
| 6 | Frontend menampilkan hasil koreksi dan alasan AI; dosen mengoreksi teks OCR atau memberi nilai per soal bila perlu, lalu menandai lembar jawaban `verified`. | **Sudah** (halaman Penilaian) |
| 7 | Dosen melihat rekap nilai lembar yang sudah diverifikasi dan mengunduh CSV. | **Sudah** (halaman Rekapitulasi) |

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

Tipe soal diambil dari `question_type` di database: `multiple_choice`, `short_answer`, atau `essay` (dijaga `CHECK` constraint di migrasi `0003`).

**Masuk antrean.** Lembar yang baru diunggah langsung diantrekan jika penilaian bisa berjalan (provider aktif dan kunci jawaban lengkap); dosen juga bisa mengantrekan lembar yang dicentang. Setelah dosen mengoreksi teks isian/uraian, lembar diantrekan dengan mode **tanpa OCR** (`answer_sheets.grading_skip_ocr`): PDF tidak dibaca lagi, hanya jawaban yang kehilangan skor yang dinilai ulang dari teks koreksi.

**Antrean.** Status penilaian ada di `answer_sheets.grading_status`: `not_graded` → `queued` → `processing` → `graded` / `failed` (kode alasan di `grading_error`). Worker berjalan di dalam proses backend dan mengambil lembar dengan `FOR UPDATE SKIP LOCKED`; lembar yang tertinggal di `processing` saat backend restart dimasukkan ke antrean lagi. Dosen bisa menghentikan penilaian kapan saja (panggilan ke model ikut dibatalkan). Error yang pasti berulang untuk lembar lain (API key ditolak, kredit habis, model tidak ada) menggagalkan seluruh antrean sekaligus.

**Membaca (OCR).** Setiap halaman dikirim terpisah ke model, **tanpa** kunci jawaban, agar model tidak "membaca" jawaban yang benar. Jawaban tertulis yang bersambung ke halaman berikutnya digabung (teks tanpa nomor soal di awal halaman dianggap lanjutan jawaban sebelumnya), teks yang diulang-ulang model dibuang, dan halaman sisa dilewati begitu semua soal sudah terjawab. Jawaban boleh tulisan tangan maupun diketik. Model juga memberi keyakinan per jawaban (`answers.ocr_confidence`, 0–1); jawaban kosong atau berkeyakinan di bawah 0,7 ditandai **perlu ditinjau** di halaman Penilaian sampai dosen mengonfirmasi (`confirmed_at`), mengoreksi, atau menilainya. Jika tidak ada satu pun jawaban terbaca, lembar gagal dengan `NO_ANSWERS_FOUND`, bukan diberi nilai 0.

**Menilai.** Pilihan ganda, jawaban kosong, dan isian yang sama persis dengan kunci dinilai langsung di kode. Isian lain dan uraian dinilai model per kelompok soal: skor 0–1, `similarity` 0–1, dan alasan singkat berbahasa Indonesia (`answers.grading_note`). Teks jawaban mahasiswa diperlakukan sebagai data, bukan instruksi.

**Menyimpan.** Hasil ditulis dalam satu transaksi: teks yang sudah dikoreksi dosen tidak ditimpa, nilai dosen (`lecturer_score`) tidak pernah diubah, dan hasil dibuang jika PDF diganti atau lembar diverifikasi selama model bekerja. Setiap lembar yang diproses dicatat di `grading_runs` (provider, model, jumlah panggilan, token, biaya, durasi, kode error).

Selain lewat aplikasi, pipeline bisa dicoba pada satu PDF tanpa database/S3 dengan `npm run grading:try`. Akurasi OCR antar-model diukur dengan alat terpisah di `ml/` (Python, CER/WER).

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
│       ├── components/               # layout/ (sidebar, Button), shared/, ui/
│       ├── features/                 # Kode per fitur: auth, exams, answer-sheets, results, settings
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
│   │   ├── lib/                      # http-error, cookies, rate-limiter, pg-errors, schemas, storage (S3), upload, zip,
│   │   │                             # secret-box (enkripsi API key), pdf-render (PDF → gambar)
│   │   ├── modules/                  # Satu folder per domain (lihat bagian 6)
│   │   ├── scripts/                  # grading-try.ts (uji pipeline AI pada satu PDF)
│   │   └── db/                       # Runner migrasi & seed, CLI pembuatan user
│   ├── database/
│   │   ├── migrations/               # 0001_*.sql, ... (berurutan, tidak diubah setelah diterapkan)
│   │   ├── seeds/                    # Data contoh development/test
│   │   ├── dev/init/                 # Skrip awal container Postgres lokal (membuat sipinter_test)
│   │   └── scripts/                  # create-app-user.sql (user DB least-privilege untuk RDS)
│   ├── tests/                        # Unit + integration test (Vitest, Supertest)
│   └── postman/                      # Koleksi Postman
│
├── ml/                               # Alat evaluasi OCR (Python, CER/WER), terpisah dari aplikasi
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

Migrasi SQL berada di dalam `backend/` agar ikut masuk ke image backend dan bisa dijalankan saat deploy.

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
| `grading` | Penilaian otomatis: endpoint antrean, worker, render PDF, OCR dan penilaian lewat AI provider (`ai-client.ts`, OpenAI-compatible) |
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

Halaman yang tersedia:

| Halaman | Isi |
| --- | --- |
| `/login` | Login dosen/admin (tidak ada pendaftaran mandiri) |
| `/dashboard` | Ringkasan dari data ujian (jumlah ujian, lembar, yang sudah/belum dinilai, ujian terbaru, progres per ujian); kosong: "Belum ada ujian" + tombol buat ujian |
| `/exams`, `/exams/[id]`, `/exams/[id]/edit` | Daftar ujian (admin melihat nama dosennya), detail ujian: upload PDF soal, kunci jawaban (CSV atau ekstrak dari PDF soal dengan AI lalu diperiksa), lembar jawaban (beberapa PDF/ZIP sekaligus dengan progres per file), kartu "Penilaian otomatis (AI)", daftar mahasiswa dengan status penilaian |
| `/questions/[examId]` | Soal & kunci jawaban: PDF soal di kiri, kartu soal per tipe di kanan, bisa diedit |
| `/answer-sheets/[id]` | Penilaian satu mahasiswa: PDF lembar jawaban, jawaban hasil OCR yang bisa dikoreksi (keyakinan OCR, filter "Perlu ditinjau", "Konfirmasi semua"), tab per tipe soal dengan alasan AI dan nilai dosen + catatan wajib, nilai ulang dengan AI, verifikasi |
| `/results/[examId]` | Rekapitulasi nilai lembar terverifikasi per tipe soal, filter status, verifikasi massal, unduh CSV dan Excel (poin per soal) |
| `/users`, `/students` | Khusus admin: Kelola Akun (daftar + tambah akun dosen/admin) dan Data Mahasiswa (daftar, cari, tambah) |
| `/settings` | Khusus admin: AI provider dan peta konektivitas |

Skor disimpan API dalam skala 0–100; UI menampilkannya sebagai poin dari total bobot soal. Batas lulus (65% dari total poin) adalah konstanta di frontend.

## 8. Database (PostgreSQL)

### Relasi tabel

```text
users (dosen/admin) 1 ──< exams 1 ──< questions 1 ──1 answer_keys
         │                  │              │
         │                  │              └──< answers >── answer_sheets
         │                  └──< answer_sheets >── students
         │                              │
         │                              ├── 1 : 1 ── scores
         │                              └──< grading_runs
         └──< sessions                   ai_provider_settings (berdiri sendiri)
```

| Tabel | Isi | Relasi penting |
| --- | --- | --- |
| `users` | Akun dosen dan admin (password berupa hash scrypt) | `role` ∈ `lecturer`, `admin` |
| `sessions` | Sesi login (hanya hash SHA-256 token) | milik satu `users` |
| `students` | Data mahasiswa (NIM sebagai `student_id`) | mahasiswa **tidak** login |
| `exams` | Ujian | milik satu dosen |
| `questions` | Soal | nomor soal unik per ujian |
| `answer_keys` | Kunci jawaban + kata kunci | satu per soal |
| `answer_sheets` | Lembar jawaban satu mahasiswa untuk satu ujian | unik per (ujian, mahasiswa); `file_path` = lokasi PDF; `verification_status`, `grading_status` |
| `answers` | Jawaban per soal: teks OCR, skor AI, kemiripan, alasan AI, koreksi dan nilai dosen | unik per (lembar jawaban, soal) |
| `scores` | Nilai akhir 0–100 | satu per lembar jawaban |
| `grading_runs` | Log setiap lembar yang diproses AI (provider, model, token, biaya, durasi, error) | milik satu lembar jawaban |
| `ai_provider_settings` | Pengaturan AI provider (API key terenkripsi), satu yang aktif | – |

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
| `backend/database/migrations/0008_grading.sql` | Antrean penilaian (`grading_status`, `grading_error`, waktu-waktunya), `answers.grading_note`, tabel `grading_runs`, provider `openrouter` |
| `backend/database/migrations/0009_review_and_confidence.sql` | `answers.ocr_confidence`, `confirmed_at`, `lecturer_note`, dan `answer_sheets.grading_skip_ocr` (nilai ulang dari teks koreksi tanpa OCR) |
| `backend/database/seeds/0001_dev_data.sql` | 3 akun, 10 mahasiswa + NIM `01`–`99` (sama seperti produksi), 3 ujian, 15 soal + kunci, 6 lembar jawaban + jawaban + nilai |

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
| AI provider | API key disimpan terenkripsi (AES-256-GCM) dan tidak pernah dikirim ke browser; base URL ke alamat link-local (metadata EC2) ditolak; isi respons error provider tidak diteruskan ke browser maupun log (hanya kode seperti `AI_TIMEOUT`); teks di lembar jawaban diperlakukan sebagai data, bukan instruksi (proteksi prompt injection). Catatan: gambar lembar jawaban dikirim ke provider AI pihak ketiga; `GRADING_DENY_DATA_COLLECTION=true` membatasi OpenRouter ke provider yang tidak menyimpan data |

## 10. Deployment

```text
                       ┌──────────────────────── EC2 (Docker Compose) ────────────────────────┐
Internet ─HTTPS:443───▶│ nginx ─┬─ /      ─▶ frontend (Next.js :3000) ─┐ API_INTERNAL_URL     │
                       │        └─ /api/* ─▶ backend  (Express :4000) ◀┘ http://backend:4000  │
                       └──────────────────────────────────┬───────────────────────────────────┘
                                                          ├──▶ AWS RDS (subnet privat, TLS verify-full)
                                                          ├──▶ AWS S3 (IAM role EC2, bucket privat)
                                                          └──▶ AI provider (OpenRouter, HTTPS keluar)
```

- Domain: `sipinter.ilkham.my.id` (satu-satunya origin yang dipakai browser) dan `sipinter-api.ilkham.my.id` (hanya `/api/*`, untuk Postman/curl; sertifikatnya belum diterbitkan). Sertifikat Let's Encrypt.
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
| 7 | Fondasi frontend (layout, API client, login) | Selesai |
| 8 | Fitur frontend (ujian, soal, penilaian, rekapitulasi, pengaturan) | Selesai |
| 9 | Penilaian otomatis (backend → AI provider: OCR + penilaian) | Selesai untuk provider OpenAI-compatible (OpenRouter, OpenAI, self-hosted); `anthropic`/`gemini` baru bisa diatur |
| 10 | Testing (unit + integration test di CI untuk setiap push dan PR) | Selesai |
| 11 | Deployment (Docker, Nginx, CI/CD ke EC2, HTTPS, backup) | Selesai, kecuali backup database terjadwal |

[Kembali ke beranda](../index.html)
