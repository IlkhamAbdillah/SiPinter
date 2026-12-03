---
layout: default
title: Dokumentasi API
---

# Dokumentasi API SiPinter

Dokumentasi seluruh endpoint Express API (`backend/`). Gambaran arsitektur backend (modul, lapisan, alur request) ada di [Arsitektur Sistem](architecture.html#6-backend-expressjs).

> Isi halaman ini sama dengan [`backend/API.md`](https://github.com/IlkhamAbdillah/SiPinter/blob/main/backend/API.md). Jika mengubah salah satu, ubah keduanya. Semua contoh di bawah diambil dari respons API sungguhan dengan data seed development.

- [Dasar](#dasar)
- [Autentikasi](#autentikasi)
- [Health](#health)
- [Users (admin)](#users-admin)
- [Students](#students)
- [Exams](#exams)
- [Questions](#questions)
- [Kunci jawaban (CSV)](#kunci-jawaban-csv)
- [Soal (PDF)](#soal-pdf)
- [Answer sheets & hasil](#answer-sheets--hasil)
- [Penilaian otomatis (AI)](#penilaian-otomatis-ai)
- [Upload lembar jawaban (PDF/ZIP)](#upload-lembar-jawaban-pdfzip)
- [Settings (admin)](#settings-admin)
- [Kode error](#kode-error)
- [Testing dengan Postman](#testing-dengan-postman)

## Dasar

| | |
| --- | --- |
| Base URL (development) | `http://localhost:4000` (langsung ke Express) atau `http://localhost:3000` (lewat Next.js, diteruskan ke Express) |
| Format body | JSON (`Content-Type: application/json`), maksimal 1 MB. Upload file memakai `multipart/form-data` dengan field `file` |
| Autentikasi | Cookie sesi `sipinter_session` (produksi: `__Host-sipinter_session`) yang diset oleh `POST /api/auth/login` |

Semua respons sukses dibungkus `data`:

```json
{ "data": { "exam_id": 1, "exam_name": "Ujian Basis Data" } }
```

Semua respons gagal memakai bentuk yang sama:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Request validation failed",
    "details": [{ "location": "body", "path": "exam_date", "message": "Invalid ISO date" }]
  }
}
```

`details` hanya ada pada error validasi. Error tak terduga selalu `500 INTERNAL_ERROR` tanpa detail SQL atau stack trace.

### Aturan akses

- Hanya **dosen (`lecturer`)** dan **admin** yang bisa login. Mahasiswa tidak punya akun.
- Dosen hanya bisa mengakses **ujian miliknya sendiri**, beserta soal dan lembar jawabannya. Admin bisa mengakses semua ujian.
- Ujian atau lembar jawaban milik dosen lain dijawab **`404`**, sama seperti data yang memang tidak ada.
- **Proteksi CSRF:** request `POST`/`PUT`/`PATCH`/`DELETE` yang membawa header `Origin` selain `APP_ORIGIN` (default `http://localhost:3000`) ditolak `403 INVALID_ORIGIN`. Request tanpa header `Origin` (Postman, curl) diizinkan.

### Tipe data

| Field | Nilai |
| --- | --- |
| `question_type` | `multiple_choice`, `short_answer`, `essay` |
| `verification_status` | `pending` (belum ditinjau dosen), `verified` (sudah ditinjau) |
| `exam_date` | Tanggal `YYYY-MM-DD` |
| `score` | Angka 0–100, atau `null` jika belum dinilai |
| `student_id` | NIM mahasiswa (string, dicocokkan persis: `01` ≠ `1`) |
| `exam_code` | Kode ujian: 3–30 huruf kecil dan angka, tanpa `_`. Unik di seluruh sistem |
| `points` | Bobot soal: > 0, maks. 1000, maks. 2 desimal (default 1) |

---

## Autentikasi

### `POST /api/auth/login`

Login dan set cookie sesi. Sesi berlaku `SESSION_TTL_HOURS` jam (default 12).

Body:

```json
{ "email": "budi.santoso@example.com", "password": "sipinter-dev" }
```

`200`:

```json
{
  "data": {
    "user": { "lecturer_id": 1, "name": "Budi Santoso", "email": "budi.santoso@example.com", "role": "lecturer" },
    "expires_at": "2026-10-20T14:38:23.224Z"
  }
}
```

Error: `401 INVALID_CREDENTIALS` (email atau password salah), `429 TOO_MANY_REQUESTS` (lebih dari 5 login gagal per IP+email, atau 50 percobaan per IP, dalam 15 menit).

### `POST /api/auth/logout`

Menghapus sesi di server dan cookie. `204` tanpa body. Aman dipanggil walau belum login.

### `GET /api/auth/me`

User yang sedang login. `200` → `{ "data": { "lecturer_id", "name", "email", "role" } }`, atau `401 UNAUTHENTICATED`.

---

## Health

Tidak perlu login.

| Endpoint | Respons |
| --- | --- |
| `GET /api/health` | `200 { "data": { "status": "ok" } }`: proses API hidup (tidak menyentuh database) |
| `GET /api/health/db` | `200 { "data": { "status": "ok", "database": "up" } }`, atau `503 DATABASE_UNAVAILABLE` |
| `GET /api/health/ai` | `200 { "data": { "status": "ok", "ai_provider": "up", "provider": "openrouter" } }`: provider AI aktif bisa dihubungi (daftar model, tanpa token). `503 AI_PROVIDER_NOT_CONFIGURED` jika belum ada provider aktif, `503 AI_PROVIDER_UNAVAILABLE` jika provider gagal dihubungi. Hasil di-cache 60 detik |

---

## Users (admin)

Hanya untuk role `admin`; dosen mendapat `403 FORBIDDEN`.

### `GET /api/users`

Daftar semua akun (`lecturer_id`, `name`, `email`, `role`). Hash password tidak pernah dikirim.

### `POST /api/users`

Membuat akun dosen atau admin.

```json
{ "name": "Dosen Baru", "email": "dosen.baru@example.com", "role": "lecturer", "password": "minimal-8-karakter" }
```

`201` → user baru. `409 EMAIL_TAKEN` jika email sudah dipakai.

---

## Students

### `GET /api/students`

Perlu login. Daftar mahasiswa (tanpa email), urut NIM. Dipakai untuk memilih pemilik lembar jawaban.

```json
{
  "data": [
    { "student_id": "01", "name": "Mahasiswa 01", "study_program": "Informatika", "enrollment_year": 2024 }
  ]
}
```

### `POST /api/students`

Hanya admin (dosen mendapat `403 FORBIDDEN`). Menambah satu mahasiswa (halaman **Data Mahasiswa**).

```json
{ "student_id": "250001", "name": "Mahasiswa Baru", "email": "opsional@example.com", "study_program": "Informatika", "enrollment_year": 2025 }
```

`student_id` (NIM) hanya huruf dan angka, maks. 30 karakter, karena dipakai di nama file lembar jawaban. `email`, `study_program`, `enrollment_year` opsional. `201` → mahasiswa baru (tanpa email). `409 STUDENT_EXISTS` jika NIM sudah ada.

---

## Exams

Semua endpoint perlu login.

Objek ujian:

```json
{
  "exam_id": 1,
  "lecturer_id": 1,
  "exam_name": "Ujian Basis Data",
  "exam_date": "2026-10-01",
  "exam_code": "basdat2026",
  "question_types": ["multiple_choice", "essay"],
  "lecturer_name": "Budi Santoso",
  "question_paper": { "filename": "Soal UTS.pdf", "uploaded_at": "2026-12-01T09:59:30.959+07:00" },
  "question_count": 5,
  "total_points": 5,
  "answer_sheet_count": 3,
  "graded_count": 3
}
```

- `exam_code`: nama file upload lembar jawaban diawali kode ini (`basdat2026_01.pdf`, `basdat2026.zip`). Input diubah ke huruf kecil. `null` untuk ujian lama yang dibuat sebelum ada kode; upload lembar jawaban ditolak sampai kodenya diisi.
- `question_types`: format soal yang dicentang dosen. Soal (lewat CSV maupun endpoint soal) hanya boleh bertipe ini.
- `question_paper`: PDF soal, atau `null`. Lokasi file di S3 tidak pernah dikirim.
- `total_points`: jumlah bobot semua soal. `graded_count`: jumlah lembar jawaban yang sudah punya nilai.

| Method & path | Body | Sukses | Keterangan |
| --- | --- | --- | --- |
| `GET /api/exams` | – | `200` array ujian | Dosen: ujian miliknya. Admin: semua. Urut tanggal terbaru |
| `POST /api/exams` | `{ "exam_name", "exam_date", "exam_code", "question_types" }` | `201` ujian | Pemilik = user yang login |
| `GET /api/exams/:examId` | – | `200` ujian | |
| `PATCH /api/exams/:examId` | field yang sama, opsional (minimal satu) | `200` ujian | Mengganti kode tidak memindahkan file yang sudah diunggah |
| `DELETE /api/exams/:examId` | – | `204` | Ikut menghapus soal, kunci, lembar jawaban, jawaban, nilai, **dan semua file ujian di S3** |

Contoh body `POST`:

```json
{
  "exam_name": "UTS Rekayasa Data 2026",
  "exam_date": "2026-12-10",
  "exam_code": "utsrekdat2026",
  "question_types": ["multiple_choice", "essay"]
}
```

Error: `404 EXAM_NOT_FOUND`, `400 VALIDATION_ERROR`, `409 EXAM_CODE_TAKEN` (kode sudah dipakai ujian lain, milik siapa pun), `409 QUESTION_TYPE_IN_USE` (`PATCH` menghapus tipe yang masih dipakai soal; `details.question_types` berisi tipe tersebut).

---

## Questions

Path: `/api/exams/:examId/questions`. Perlu login dan akses ke ujiannya.

Objek soal:

```json
{
  "question_id": 1,
  "exam_id": 1,
  "question_number": 1,
  "question_type": "essay",
  "question_text": "Jelaskan perbedaan primary key dan foreign key.",
  "points": 1,
  "answer_key": {
    "correct_answer": "Primary key mengidentifikasi baris secara unik, sedangkan foreign key mereferensikan key pada tabel lain.",
    "keywords": "primary key,foreign key,unik,referensi"
  }
}
```

`answer_key` bernilai `null` jika soal belum punya kunci jawaban.

| Method & path | Body | Sukses |
| --- | --- | --- |
| `GET /api/exams/:examId/questions` | – | `200` array soal, urut `question_number` |
| `POST /api/exams/:examId/questions` | lihat di bawah | `201` soal |
| `GET /api/exams/:examId/questions/:questionId` | – | `200` soal |
| `PATCH /api/exams/:examId/questions/:questionId` | field yang diubah saja | `200` soal |
| `DELETE /api/exams/:examId/questions/:questionId` | – | `204` (ikut menghapus kunci dan jawaban mahasiswa untuk soal ini) |

Body `POST`:

```json
{
  "question_number": 1,
  "question_type": "multiple_choice",
  "question_text": "Perintah SQL untuk mengambil data adalah ...",
  "points": 2.5,
  "answer_key": { "correct_answer": "B", "keywords": null }
}
```

- `answer_key` opsional. Soal dan kuncinya disimpan dalam satu transaksi: jika salah satu gagal, keduanya batal.
- `question_type` harus salah satu `question_types` ujian.
- `points` opsional (default 1).
- `correct_answer` maksimal 10.000 karakter; untuk `multiple_choice` harus satu huruf `A`–`E` (disimpan huruf besar). `keywords` opsional, maksimal 2.000 karakter (string kosong dianggap `null`).

Body `PATCH` (semua opsional, minimal satu):

- `question_number`, `question_type`, `question_text`, `points`: diganti jika dikirim.
- `answer_key`: objek → mengganti kunci jawaban; `null` → menghapus kunci; tidak dikirim → tidak berubah.

Error: `404 EXAM_NOT_FOUND`, `404 QUESTION_NOT_FOUND`, `409 QUESTION_NUMBER_TAKEN` (nomor soal sudah dipakai di ujian ini), `422 QUESTION_TYPE_NOT_ENABLED`, `422 INVALID_CHOICE`, `400 VALIDATION_ERROR`.

---

## Kunci jawaban (CSV)

Cara utama mengisi soal: dosen mengunduh template, mengisinya di Excel, lalu mengunggahnya. Perlu login dan akses ke ujiannya.

| Method & path | Body | Sukses |
| --- | --- | --- |
| `GET /api/exams/:examId/answer-key/template` | – | `200` file `text/csv` (`<kode>_kunci.csv`), **bukan JSON** |
| `POST /api/exams/:examId/answer-key` | `multipart/form-data`, field `file` (CSV, maks. 1 MB) | `201` ringkasan + daftar soal |
| `POST /api/exams/:examId/answer-key/extract` | – | `200` pratinjau (tidak disimpan) |
| `POST /api/exams/:examId/answer-key/rows` | `{ "rows": [ { "nomor", "tipe", "pertanyaan", "kunci_jawaban", "bobot", "kata_kunci" } ] }` | `201` ringkasan + daftar soal |

**Ekstrak dari PDF soal**: `extract` membaca PDF soal ujian (maks. 20 halaman) dengan provider AI aktif, halaman per halaman, dan mengembalikan soal yang ditemukan dalam kolom yang sama dengan CSV (semua nilai string). Kunci jawaban hanya diisi jika tertulis di PDF; bobot `1` jika tidak tertulis. Soal dengan tipe yang tidak dicentang di ujian dilewati (nomornya di `skipped_types`). Tidak ada yang disimpan:

```json
{ "data": { "pages_read": 2, "skipped_types": [], "rows": [ { "nomor": "1", "tipe": "pilgan", "pertanyaan": "Ibu kota Indonesia?\nA. Bandung\nB. Jakarta", "kunci_jawaban": "B", "bobot": "1", "kata_kunci": "" } ] } }
```

Dosen memeriksa dan melengkapi baris di halaman ujian, lalu menyimpannya lewat `rows`, yang memakai **validasi dan aturan yang sama** dengan upload CSV (semua baris atau tidak sama sekali; `row` di `details.errors` = urutan baris mulai 1). Error `extract`: `409 QUESTION_PAPER_MISSING`, `409 AI_PROVIDER_*`, `422 INVALID_PDF`, `502 EXTRACTION_FAILED` (`details.reason` = kode error AI). Permintaan ini menunggu AI selesai (bisa puluhan detik).

Template hanya berisi header (UTF-8 dengan BOM, pemisah `;`):

```csv
nomor;tipe;pertanyaan;kunci_jawaban;bobot;kata_kunci
1;pilgan;Apa kepanjangan ETL?;B;1;
2;isian;Bahasa query basis data relasional?;SQL;2,5;sql, structured query language
3;uraian;Jelaskan perbedaan data warehouse dan data lake.;Data warehouse menyimpan ...;10;skema, terstruktur
```

| Kolom | Isi |
| --- | --- |
| `nomor` | Wajib. Bilangan bulat ≥ 1, unik |
| `tipe` | Wajib. `pilgan`, `isian`, atau `uraian` (juga diterima: `multiple_choice`, `short_answer`, `essay`). Harus tipe yang dicentang di ujian |
| `pertanyaan` | Wajib, maks. 10.000 karakter |
| `kunci_jawaban` | Wajib. Pilgan: satu huruf `A`–`E` |
| `bobot` | Opsional (kosong = 1). Koma desimal diterima (`2,5`) |
| `kata_kunci` | Opsional, dipisah koma. Diabaikan untuk pilgan |

- Pemisah `;`, `,` atau tab dideteksi dari baris header. Header tidak membedakan huruf besar/kecil dan boleh memakai spasi (`Kunci Jawaban`). Teks UTF-8 (dengan/tanpa BOM) dan Windows-1252 (Excel "CSV" biasa) diterima. Baris kosong diabaikan.
- **Semua atau tidak sama sekali.** Jika ada baris salah, tidak ada yang disimpan dan respons `422 INVALID_ANSWER_KEY` berisi daftar kesalahan per baris (maks. 100):

  ```json
  {
    "error": {
      "code": "INVALID_ANSWER_KEY",
      "message": "Some rows of the answer key are invalid",
      "details": {
        "errors": [{ "row": 2, "column": "kunci_jawaban", "code": "INVALID_CHOICE", "message": "Multiple-choice answer key must be one letter from A to E" }]
      }
    }
  }
  ```

  Kode per baris: `INVALID_NUMBER`, `DUPLICATE_NUMBER`, `INVALID_TYPE`, `TYPE_NOT_ENABLED`, `MISSING_QUESTION`, `MISSING_ANSWER`, `INVALID_CHOICE`, `INVALID_POINTS`, `TOO_LONG`.
- Jika valid, **seluruh** soal dan kunci jawaban ujian diganti isi CSV dalam satu transaksi.
- Ditolak `409 EXAM_ALREADY_GRADED` jika sudah ada lembar jawaban yang dinilai (jawaban mahasiswa terikat ke soal lama).

Respons sukses:

```json
{
  "data": {
    "question_count": 3,
    "by_type": { "multiple_choice": 1, "short_answer": 1, "essay": 1 },
    "total_points": 13.5,
    "questions": [{ "question_id": 16, "question_number": 1, "question_type": "multiple_choice", "points": 1, "...": "..." }]
  }
}
```

Error lain: `422 INVALID_CSV_HEADER` (`details.missing` = kolom wajib yang tidak ada), `422 EMPTY_ANSWER_KEY`, `422 INVALID_CSV`, `422 TOO_MANY_QUESTIONS` (> 1000 baris), `415 UNSUPPORTED_FILE_TYPE` (mis. file `.xlsx`), `413 FILE_TOO_LARGE`.

---

## Soal (PDF)

PDF lembar soal untuk ditampilkan di web. Nama file bebas. Perlu login dan akses ke ujiannya.

| Method & path | Body | Sukses |
| --- | --- | --- |
| `PUT /api/exams/:examId/question-paper` | `multipart/form-data`, field `file` (PDF) | `200` objek ujian (dengan `question_paper`). Mengganti file lama |
| `GET /api/exams/:examId/question-paper` | – | `302` redirect ke URL S3 sementara (berlaku 5 menit) |
| `DELETE /api/exams/:examId/question-paper` | – | `204` |

`GET` dipakai langsung sebagai `href`/`src` di browser (tab baru atau `<iframe>`), bukan lewat `fetch`.

Error: `404 QUESTION_PAPER_NOT_FOUND`, `415 UNSUPPORTED_FILE_TYPE`, `413 FILE_TOO_LARGE`, `502 STORAGE_UNAVAILABLE`, `503 STORAGE_NOT_CONFIGURED`.

---

## Answer sheets & hasil

Satu lembar jawaban = jawaban satu mahasiswa untuk satu ujian. Jawaban (`answers`) dan nilai (`score`) diisi oleh pipeline penilaian otomatis (backend memanggil AI provider aktif). Dari browser, dosen bisa **mengoreksi teks jawaban** jika hasil OCR salah (lihat [koreksi jawaban](#koreksi-jawaban-hasil-ocr)) dan **menetapkan nilai tiap soal** yang menggantikan skor sistem (lihat [nilai dosen](#nilai-dosen-per-soal)); nilai akhir lembar selalu dihitung API dari nilai per soal. PDF diunggah lewat [upload lembar jawaban](#upload-lembar-jawaban-pdfzip); `has_file` menunjukkan apakah PDF sudah ada (lokasi file di S3 tidak pernah dikirim ke client).

Objek ringkasan lembar jawaban:

```json
{
  "answer_sheet_id": 1,
  "exam_id": 1,
  "student_id": "240001",
  "student_name": "Muhammad Rizky",
  "verification_status": "verified",
  "has_file": true,
  "original_filename": "basdat2026_01.pdf",
  "file_uploaded_at": "2026-12-01T10:07:00.000Z",
  "score": 88.5,
  "type_scores": { "multiple_choice": 95, "essay": 82.5 },
  "grading_status": "graded",
  "grading_error": null,
  "graded_at": "2026-12-03T09:12:00.000Z"
}
```

`score` adalah nilai akhir 0–100 (`null` sampai dinilai). `type_scores` berisi nilai 0–100 per tipe soal yang ada di ujian (`multiple_choice`, `short_answer`, `essay`), dihitung dengan rumus bobot yang sama: `Σ(skor jawaban × points) / Σ points × 100` untuk soal bertipe itu saja (skor jawaban = nilai dosen jika ada, selain itu skor sistem); soal yang tidak dijawab dihitung 0. Nilainya `null` selama lembar belum dinilai atau pipeline belum mengisi skor per jawaban untuk tipe itu. `grading_status`, `grading_error`, `graded_at`: posisi lembar di antrean [penilaian otomatis](#penilaian-otomatis-ai).

| Method & path | Body | Sukses | Keterangan |
| --- | --- | --- | --- |
| `GET /api/exams/:examId/answer-sheets` | – | `200` array ringkasan | Sekaligus rekap hasil ujian. Urut NIM |
| `POST /api/exams/:examId/answer-sheets` | `{ "student_id": "240004" }` | `201` ringkasan | Mendaftarkan lembar tanpa file. Status awal `pending`, `score` `null` |
| `POST /api/exams/:examId/answer-sheets/upload` | `multipart/form-data` | `201`/`200` laporan | Lihat [upload lembar jawaban](#upload-lembar-jawaban-pdfzip) |
| `POST /api/exams/:examId/answer-sheets/verify` | `{ "sheet_ids": [8, 9] }` | `200 { "verified": [8, 9] }` | Verifikasi massal, **semua atau tidak sama sekali**. Jika ada lembar yang tidak bisa diverifikasi (bukan milik ujian ini, belum dinilai, sedang dinilai AI), tidak ada yang diubah: `409 SHEETS_NOT_VERIFIABLE` dengan `details` = `[{ "answer_sheet_id", "student_id", "reason" }]` (`reason`: `ANSWER_SHEET_NOT_FOUND`, `ANSWER_SHEET_NOT_GRADED`, `GRADING_IN_PROGRESS`). Lembar yang sudah `verified` dihitung berhasil |
| `GET /api/exams/:examId/answer-sheets/export.xlsx` | – | `200` file `.xlsx`, **bukan JSON** | Rekap Excel: satu baris per mahasiswa dengan poin tiap soal, poin per tipe soal, total poin, nilai 0–100, dan status (Belum dinilai / Menunggu verifikasi / Lulus / Belum lulus, batas lulus 65%) |
| `GET /api/answer-sheets/:sheetId` | – | `200` detail | Lihat di bawah |
| `GET /api/answer-sheets/:sheetId/file` | – | `302` | Redirect ke URL S3 sementara (5 menit) untuk melihat PDF-nya |
| `PATCH /api/answer-sheets/:sheetId` | `{ "verification_status": "verified" }` | `200` detail | `verified` hanya untuk lembar yang sudah dinilai. Saat diverifikasi, skor sistem setiap isian/uraian yang belum punya nilai dosen disimpan sebagai `lecturer_score` (nilai akhir tidak berubah) |
| `PUT /api/answer-sheets/:sheetId/answers/:questionId` | `{ "student_answer_text": "..." }` | `200` detail | Koreksi teks jawaban hasil OCR. Lihat [koreksi jawaban](#koreksi-jawaban-hasil-ocr) |
| `PUT /api/answer-sheets/:sheetId/answers/:questionId/score` | `{ "points": 4.5, "note": "..." }` | `200` detail | Nilai dosen untuk satu soal. Lihat [nilai dosen](#nilai-dosen-per-soal) |
| `POST /api/answer-sheets/:sheetId/answers/confirm` | – | `200` detail | **Konfirmasi semua**: dosen menyatakan semua teks hasil OCR sudah diperiksa dan benar (`confirmed_at` diisi). Nilai tidak berubah; jawaban tidak lagi `needs_review`. Lembar `verified` ditolak `409 ANSWER_SHEET_VERIFIED` |
| `DELETE /api/answer-sheets/:sheetId` | – | `204` | Ikut menghapus jawaban, nilai, dan PDF-nya di S3 |

Detail lembar jawaban = ringkasan + `exam_name` + `answers`. `answers` berisi **semua soal** ujian beserta bobot (`points`) dan kunci jawabannya (`correct_answer`, `null` jika belum ada); untuk soal yang belum dijawab, `answer_id` dan `student_answer_text` bernilai `null`. `score` per jawaban adalah bagian dari bobot soal yang diberikan pipeline (0–1, mis. `0.8` dari bobot 5 = 4 poin), `null` jika belum dinilai. `similarity` adalah kemiripan semantik dengan kunci jawaban dari pipeline (0–1, untuk isian dan uraian). `lecturer_score` adalah nilai dosen dalam bentuk yang sama (0–1) dan menggantikan `score` saat dihitung; `lecturer_scored_at` waktu nilai itu ditetapkan. `original_answer_text` berisi teks OCR sebelum koreksi pertama dosen dan `corrected_at` waktu koreksi terakhir (keduanya `null` jika belum pernah dikoreksi). `grading_note` adalah alasan singkat skor sistem dari pipeline (bahasa Indonesia), `null` sebelum dinilai atau setelah teksnya dikoreksi. `lecturer_note` adalah alasan nilai dosen. `ocr_confidence` adalah keyakinan AI bahwa teks OCR persis sama dengan tulisan mahasiswa (0–1, `null` jika model tidak memberikannya). `confirmed_at` diisi oleh **Konfirmasi semua**. `needs_review` bernilai `true` untuk jawaban lembar yang sudah dinilai yang **kosong/tidak terbaca atau `ocr_confidence` < 0,7**, selama belum dikonfirmasi, dikoreksi, atau diberi nilai dosen (badge "Perlu ditinjau" di halaman Penilaian).

```json
{
  "data": {
    "answer_sheet_id": 1,
    "exam_id": 1,
    "student_id": "240001",
    "student_name": "Muhammad Rizky",
    "verification_status": "verified",
    "has_file": true,
    "original_filename": null,
    "file_uploaded_at": null,
    "score": 88.5,
    "type_scores": { "essay": 88.5 },
    "exam_name": "Ujian Basis Data",
    "answers": [
      {
        "question_id": 1,
        "question_number": 1,
        "question_type": "essay",
        "question_text": "Jelaskan perbedaan primary key dan foreign key.",
        "points": 1,
        "correct_answer": "Primary key mengidentifikasi baris secara unik, sedangkan foreign key mereferensikan key pada tabel lain.",
        "answer_id": 1,
        "student_answer_text": "Primary key adalah identitas unik, sedangkan foreign key menghubungkan tabel.",
        "score": 0.95,
        "similarity": 0.93,
        "lecturer_score": null,
        "lecturer_scored_at": null,
        "original_answer_text": null,
        "corrected_at": null,
        "grading_note": null,
        "lecturer_note": null,
        "ocr_confidence": 0.92,
        "confirmed_at": null,
        "needs_review": false
      }
    ]
  }
}
```

Error: `404 EXAM_NOT_FOUND`, `404 ANSWER_SHEET_NOT_FOUND`, `404 ANSWER_SHEET_FILE_NOT_FOUND`, `409 ANSWER_SHEET_EXISTS` (mahasiswa sudah punya lembar jawaban di ujian ini), `422 UNKNOWN_STUDENT` (NIM tidak ada), `409 ANSWER_SHEET_NOT_GRADED` (verifikasi sebelum ada nilai), `400 VALIDATION_ERROR`.

### Koreksi jawaban hasil OCR

`PUT /api/answer-sheets/:sheetId/answers/:questionId` dengan body `{ "student_answer_text": "..." }` (1–10.000 karakter setelah spasi di awal/akhir dibuang; teks kosong atau lebih panjang ditolak `400 VALIDATION_ERROR`. Untuk soal yang memang tidak dijawab, beri [nilai dosen](#nilai-dosen-per-soal) 0). Dipakai dosen di halaman penilaian ketika OCR salah membaca jawaban.

- Jika baris jawaban belum ada (OCR tidak menemukan jawaban), baris baru dibuat.
- Teks dari pipeline disimpan di `original_answer_text` pada koreksi pertama; koreksi berikutnya tidak menimpanya.
- Skor sistem, kemiripan, alasan AI, dan nilai dosen untuk jawaban itu dihapus, karena dihitung dari teks yang salah. Pilihan ganda dan isian yang sama persis dengan kunci langsung dinilai ulang **di kode** dan nilai akhir lembar dihitung ulang. Jawaban lain (isian/uraian) **dinilai ulang oleh AI dari teks koreksi** jika penilaian bisa berjalan (provider aktif dan kunci lengkap): lembar masuk antrean dengan mode *tanpa OCR* (PDF tidak dibaca lagi, hanya jawaban yang belum punya skor yang dikirim ke model). Jika AI belum aktif, jawaban itu menunggu [nilai dosen](#nilai-dosen-per-soal). Selama ada jawaban tanpa skor, nilai akhir lembar `null`. Skor jawaban lain tetap. Menyimpan teks yang sama persis tidak mengubah apa pun.
- Lembar yang sudah `verified` ditolak (`409 ANSWER_SHEET_VERIFIED`); kembalikan ke `pending` dulu.

Respons: `200` detail lembar jawaban. Error: `404 ANSWER_SHEET_NOT_FOUND`, `404 QUESTION_NOT_FOUND` (soal bukan milik ujian lembar ini), `409 ANSWER_SHEET_VERIFIED`, `400 VALIDATION_ERROR`.

### Nilai dosen per soal

`PUT /api/answer-sheets/:sheetId/answers/:questionId/score` dengan body `{ "points": 4.5, "note": "Konsep benar, contoh kurang tepat" }`: poin yang diberikan dosen untuk satu soal, dari `0` sampai bobot soal (maks. 2 desimal). **`note` wajib** (1–1000 karakter) setiap kali `points` diisi; tanpa catatan ditolak `400 VALIDATION_ERROR`. Catatan disimpan di `lecturer_note`. `{ "points": null }` menghapus nilai dosen (dan catatannya) sehingga skor sistem dipakai lagi.

- Disimpan di `lecturer_score` (poin ÷ bobot) dan menggantikan skor sistem. Pipeline tidak pernah menimpanya.
- Setelah itu **nilai akhir lembar dihitung ulang**: `Σ(nilai per soal × points) / Σ points × 100`, dengan nilai per soal = nilai dosen jika ada, selain itu skor sistem; soal yang tidak dijawab dihitung 0. Selama ada soal terjawab yang belum punya skor sama sekali, lembar belum punya nilai akhir (`score` `null`).
- Lembar yang sudah `verified` ditolak (`409 ANSWER_SHEET_VERIFIED`).

Error: `404 ANSWER_SHEET_NOT_FOUND`, `404 QUESTION_NOT_FOUND`, `409 ANSWER_SHEET_VERIFIED`, `422 SCORE_ABOVE_POINTS` (melebihi bobot soal), `400 VALIDATION_ERROR`.

---

## Penilaian otomatis (AI)

Backend memanggil **provider AI aktif** (lihat [AI provider](#ai-provider)) langsung; tidak ada AI service terpisah. Untuk tiap lembar: PDF diambil dari S3 → tiap halaman dirender jadi gambar → model vision membaca jawaban tulisan tangan (OCR, **tanpa** melihat kunci jawaban) → pilihan ganda, jawaban kosong, dan isian yang sama persis dengan kunci dinilai **di kode**; isian lain dan uraian dinilai **model** (skor 0–1, `similarity` 0–1, alasan singkat berbahasa Indonesia di `grading_note`; pilihan ganda tidak diberi alasan) → halaman dibaca berurutan; jawaban isian/uraian yang bersambung ke halaman berikutnya digabung (teks tanpa nomor soal di awal halaman dianggap lanjutan jawaban sebelumnya, teks yang diulang-ulang model dibuang) dan pembacaan **berhenti lebih awal** begitu semua soal sudah punya jawaban, kecuali halaman terakhir yang dibaca berisi jawaban tertulis yang mungkin bersambung (halaman kosong di akhir tidak dikirim ke AI) → nilai akhir dihitung dengan rumus yang sama seperti [nilai dosen](#nilai-dosen-per-soal). Provider yang didukung untuk penilaian: `openrouter`, `openai`, `self_hosted` (OpenAI-compatible). OCR juga mengembalikan keyakinan per jawaban (`ocr_confidence`, nilai terendah bila jawaban tersebar di beberapa halaman) dan bisa membaca jawaban yang diketik maupun ditulis tangan.

Penilaian berjalan **di background** (worker di proses backend, antrean = kolom `grading_status` di `answer_sheets`): request hanya memasukkan lembar ke antrean dan langsung menjawab `202`. Status lembar: `not_graded` → `queued` → `processing` → `graded` / `failed` (`grading_error` berisi kode, mis. `AI_TIMEOUT`; isi error provider tidak pernah disimpan atau dikirim).

Aturan yang dijaga pipeline:
- Teks jawaban yang sudah **dikoreksi dosen** (`corrected_at`) tidak ditimpa OCR; soal itu dinilai dari teks koreksi.
- `lecturer_score` tidak pernah disentuh (tetap menggantikan skor sistem).
- Lembar `verified` tidak pernah diantrekan atau diubah. Jika PDF diganti saat lembar sedang diproses, hasilnya dibuang dan lembar diantrekan ulang dengan file baru.
- Jika API key ditolak, kredit habis, model tidak ada, atau provider belum diatur, lembar itu **dan semua lembar lain di antrean** langsung `failed` dengan kode yang sama (tidak membuang panggilan).

| Method & path | Body | Sukses | Keterangan |
| --- | --- | --- | --- |
| `GET /api/exams/:examId/grading` | – | `200` ringkasan | Jumlah per status, provider aktif, alasan tidak bisa mulai (`blocked_by`), status tiap lembar, dan `progress`: log progres worker untuk ujian ini (terbaru dulu, maks. 40, hanya di memori sehingga kosong lagi setelah backend restart). Dipoll frontend selama ada antrean |
| `POST /api/exams/:examId/grading` | `{ "sheet_ids"?: [8, 9], "limit"?: 3, "regrade"?: false }` | `202` ringkasan + `queued_now` | `sheet_ids`: tepat lembar yang dicentang dosen (ikut dinilai ulang walau sudah punya nilai; lembar `verified`, tanpa PDF, atau sudah di antrean dilewati). Tanpa `sheet_ids`: lembar yang **perlu dinilai** (belum dinilai atau gagal), maksimal `limit` (urut NIM); `regrade: true` juga mengambil yang sudah dinilai. Lembar yang dikoreksi dosen setelah dinilai **tidak** dihitung perlu dinilai |
| `DELETE /api/exams/:examId/grading` | – | `200` ringkasan + `cancelled` | **Hentikan penilaian**: lembar `queued` dikeluarkan dari antrean, lembar `processing` dihentikan (worker memeriksa tiap 3 detik, membatalkan panggilan model yang sedang berjalan, dan membuang hasilnya). Lembar kembali ke status sebelum diantrekan |

```json
{
  "data": {
    "not_graded": 7, "queued": 2, "processing": 1, "graded": 0, "failed": 0,
    "needs_grading": 7, "regradable": 7,
    "provider": { "provider": "openrouter", "model": "nvidia/nemotron-3.5-super-vl:free" },
    "blocked_by": null,
    "sheets": [
      { "answer_sheet_id": 8, "student_id": "240001", "grading_status": "processing", "grading_error": null, "graded_at": null, "score": null }
    ],
    "progress": [
      { "at": "2026-12-03T10:20:31.000Z", "student_id": "240001", "message": "Halaman 1/4 dibaca: 21 jawaban (24,5 dtk).", "tone": "info" }
    ],
    "queued_now": 3
  }
}
```

`blocked_by` (dan error `409` dari `POST`): `AI_PROVIDER_NOT_CONFIGURED` (belum ada provider aktif), `AI_PROVIDER_UNSUPPORTED` (`anthropic`/`gemini` belum didukung untuk penilaian), `AI_PROVIDER_INCOMPLETE`, `AI_PROVIDER_KEY_UNREADABLE`, `EXAM_HAS_NO_ANSWER_KEY` (ada soal tanpa kunci). `POST` juga bisa `409 NOTHING_TO_GRADE`, `404 EXAM_NOT_FOUND`, `400 VALIDATION_ERROR` (`limit` 1–1000).

Kode `grading_error` per lembar: `AI_UNREACHABLE`, `AI_TIMEOUT`, `AI_AUTH_REJECTED`, `AI_INSUFFICIENT_CREDITS`, `AI_RATE_LIMITED`, `AI_MODEL_NOT_FOUND`, `AI_DATA_POLICY_BLOCKED`, `AI_HTTP_ERROR`, `AI_EMPTY_RESPONSE`, `AI_INVALID_OUTPUT` (JSON model rusak dua kali), `PDF_INVALID`, `PDF_TOO_MANY_PAGES`, `PDF_RENDER_FAILED`, `NO_ANSWERS_FOUND` (tidak ada satu pun jawaban terbaca; lebih mungkin salah baca atau salah file daripada lembar kosong, jadi tidak diberi nilai 0), `OBJECT_TOO_LARGE`, `STORAGE_UNAVAILABLE`, `EXAM_HAS_NO_ANSWER_KEY`, `GRADING_INTERRUPTED`, `INTERNAL_ERROR`, serta kode `AI_PROVIDER_*` di atas. Setiap lembar yang diproses dicatat di tabel `grading_runs` (provider, model, jumlah panggilan, token, biaya US$ jika dilaporkan provider, durasi, kode error).

Env backend: `GRADING_ENABLED` (default `true`), `GRADING_CONCURRENCY` (`1`), `GRADING_AI_TIMEOUT_SECONDS` (`180`, per panggilan model), `GRADING_PDF_DPI` (`150`), `GRADING_MAX_PAGES` (`20`), `GRADING_DENY_DATA_COLLECTION` (`false`; OpenRouter: hanya provider yang tidak menyimpan/melatih dengan prompt — kebanyakan model `:free` tidak punya, sehingga gagal `AI_DATA_POLICY_BLOCKED`).

---

## Upload lembar jawaban (PDF/ZIP)

`POST /api/exams/:examId/answer-sheets/upload`, `multipart/form-data`:

| Field | Isi |
| --- | --- |
| `file` | Wajib. Satu PDF atau satu ZIP. Jenis file dicek dari isinya, bukan dari ekstensi. Untuk banyak PDF, frontend mengirim satu permintaan per file |
| `replace` | Opsional, `true`/`false` (default `false`). Ganti file mahasiswa yang sudah punya file |

Nama file menentukan mahasiswanya (huruf besar/kecil kode dan ekstensi tidak dibedakan; NIM harus persis sama dengan di database):

| Jenis | Nama | Contoh |
| --- | --- | --- |
| PDF satu mahasiswa | `<kode>_<NIM>.pdf` atau `<NIM>.pdf` | `utsrekdat2026_01.pdf`, `240001.pdf` |
| ZIP banyak mahasiswa | `<kode>.zip` berisi `<kode>_<NIM>.pdf` | `utsrekdat2026.zip` |

Aturan:

- `<kode>` harus sama dengan `exam_code` ujian di URL (`422 EXAM_CODE_MISMATCH`). `<NIM>.pdf` tanpa kode dianggap milik ujian di URL. Ujian tanpa kode: `409 EXAM_CODE_MISSING`.
- Setiap PDF dibuka dengan pdf.js sebelum disimpan; PDF rusak (walau diawali `%PDF-`) ditolak `422 INVALID_PDF` (di ZIP: dilewati dengan kode `INVALID_PDF`).
- Lembar yang berhasil diunggah **langsung masuk antrean penilaian AI** jika penilaian bisa berjalan (provider aktif dan semua soal punya kunci). Jumlahnya di `grading_queued`; jika tidak bisa, lembar tetap `not_graded` dan dinilai lewat tombol di halaman ujian.
- Lembar jawaban dibuat otomatis jika belum ada. Lembar yang sudah terdaftar tanpa file langsung diberi file.
- Mahasiswa yang sudah punya file: ditolak `ANSWER_SHEET_HAS_FILE`, kecuali `replace=true`. Saat diganti, jawaban dan nilai lama dihapus. Lembar `verified` tidak pernah diganti (`ANSWER_SHEET_VERIFIED`).
- Batas: PDF 20 MB (`UPLOAD_MAX_PDF_MB`), ZIP 100 MB (`UPLOAD_MAX_ZIP_MB`), maks. 200 PDF per ZIP, total isi ZIP setelah diekstrak maks. 500 MB.
- Di dalam ZIP, folder diabaikan (hanya nama file yang dipakai); `__MACOSX/` dan file tersembunyi dilewati diam-diam.

**PDF tunggal**: setiap masalah menjadi error biasa (`422 INVALID_FILENAME`, `422 INVALID_PDF`, `422 UNKNOWN_STUDENT`, `409 ANSWER_SHEET_HAS_FILE`, `409 ANSWER_SHEET_VERIFIED`, `413 FILE_TOO_LARGE`, `415 UNSUPPORTED_FILE_TYPE`, ...).

**ZIP**: diproses per file. File yang bermasalah dilewati dan dilaporkan; file lain tetap tersimpan. Status `201` jika minimal satu file tersimpan, `200` jika tidak ada.

```json
{
  "data": {
    "uploaded": [
      { "answer_sheet_id": 7, "student_id": "01", "filename": "utsrekdat2026_01.pdf", "replaced": false }
    ],
    "skipped": [
      { "filename": "utsrekdat2026_999.pdf", "code": "UNKNOWN_STUDENT", "message": "No student with NIM 999" }
    ],
    "grading_queued": 1
  }
}
```

Kode di `skipped`: `INVALID_FILENAME`, `EXAM_CODE_MISMATCH`, `DUPLICATE_STUDENT` (NIM sama dua kali di satu ZIP), `NOT_A_PDF`, `INVALID_PDF`, `FILE_TOO_LARGE`, `ENCRYPTED_ENTRY`, `INVALID_ENTRY`, `UNKNOWN_STUDENT`, `ANSWER_SHEET_HAS_FILE`, `ANSWER_SHEET_VERIFIED`, `STORAGE_UNAVAILABLE`.

ZIP yang rusak atau berisi nama file berbahaya (`..`, path absolut) ditolak seluruhnya `422 INVALID_ZIP`; terlalu banyak file `422 ZIP_TOO_MANY_FILES`; terlalu besar setelah diekstrak `422 ZIP_TOO_LARGE`.

Contoh dengan curl (setelah login dan menyimpan cookie di `jar`):

```bash
curl -b jar -F "file=@utsrekdat2026.zip" http://localhost:4000/api/exams/4/answer-sheets/upload
curl -b jar -F "file=@utsrekdat2026_05.pdf" -F "replace=true" http://localhost:4000/api/exams/4/answer-sheets/upload
```

---

## Settings (admin)

Halaman **Pengaturan** untuk developer/admin. Semua endpoint di bawah `/api/settings` butuh login **admin** (dosen: `403 FORBIDDEN`).

### AI provider

Provider yang didukung: `anthropic`, `openai`, `gemini`, `self_hosted` (server OpenAI-compatible, mis. Ollama `http://host:11434/v1`), `openrouter` (`https://openrouter.ai/api/v1`; daftar model hanya yang menerima gambar, dan tes juga memeriksa API key ke `{base_url}/key` karena daftar modelnya publik). API key disimpan **terenkripsi** (AES-256-GCM dengan `SETTINGS_ENCRYPTION_KEY`) dan tidak pernah dikirim balik; respons hanya berisi `has_api_key`. Maksimal satu provider aktif; [penilaian otomatis](#penilaian-otomatis-ai) memakai provider aktif ini.

| Method & path | Body | Sukses | Keterangan |
| --- | --- | --- | --- |
| `GET /api/settings/ai` | – | `200` pengaturan | Semua provider, juga yang belum diisi |
| `PUT /api/settings/ai/:provider` | `{ "model"?, "base_url"?, "api_key"? }` | `200` pengaturan | Field yang tidak dikirim tidak berubah. `""` mengosongkan `model`/`base_url`; `"api_key": null` menghapus key |
| `PUT /api/settings/ai/active` | `{ "provider": "anthropic" }` atau `{ "provider": null }` | `200` pengaturan | Hanya provider lengkap: `model`, API key (kecuali `self_hosted`), dan `base_url` (wajib untuk `self_hosted`) |
| `POST /api/settings/ai/:provider/test` | `{ "base_url"?, "api_key"?, "model"? }` (opsional) | `200` hasil tes | Memanggil endpoint daftar model provider (tidak memakai token) dan mengembalikan `models`. Field di body dipakai **sebagai ganti** nilai tersimpan untuk panggilan ini saja (tidak disimpan), jadi daftar model bisa diambil sebelum menyimpan. Model tidak wajib. Lihat hasil tes di bawah |

```json
{
  "data": {
    "encryption_configured": true,
    "active_provider": "anthropic",
    "providers": [
      { "provider": "anthropic", "model": "claude-sonnet-5-5", "base_url": null, "has_api_key": true, "is_active": true, "updated_at": "2026-12-02T10:00:00.000Z" },
      { "provider": "openai", "model": null, "base_url": null, "has_api_key": false, "is_active": false, "updated_at": null }
    ]
  }
}
```

`base_url` harus `http`/`https`, tanpa alamat link-local (`169.254.x.x`, metadata EC2). Kosong = endpoint resmi provider. Untuk `self_hosted`, jika `{base_url}/models` menjawab 404 API juga mencoba `{base_url}/v1/models` lalu `/api/tags` (Ollama); base URL yang berhasil dikembalikan sebagai `resolved_base_url` (tidak otomatis disimpan).

Error: `400 VALIDATION_ERROR`, `409 AI_PROVIDER_INCOMPLETE` (`details.missing`: `model` / `api_key` / `base_url`; juga saat field yang dibutuhkan provider aktif dihapus), `503 SETTINGS_ENCRYPTION_NOT_CONFIGURED` (menyimpan API key tanpa `SETTINGS_ENCRYPTION_KEY`).

### Tes konektivitas

`GET /api/settings/connectivity/:target`, `target` ∈ `database` (`SELECT 1`), `storage` (tulis lalu hapus objek kecil `exams/_connectivity/probe.txt` di S3; di dalam prefix `exams/` karena IAM role EC2 hanya boleh menulis di sana), `ai_provider` (tes provider aktif). Browser → nginx → frontend/backend dites langsung dari browser.

Endpoint tes (termasuk `POST .../test`) selalu menjawab `200`; hasilnya ada di `status`:

```json
{ "data": { "status": "up", "code": "OK", "latency_ms": 212, "models": ["claude-sonnet-5-5"], "provider": "anthropic" } }
```

| `status` | `code` | Arti |
| --- | --- | --- |
| `up` | `OK` | Terhubung |
| `up` | `MODEL_NOT_FOUND` | Terhubung, tetapi model yang disimpan tidak ada di daftar model provider |
| `not_configured` | `NOT_CONFIGURED`, `INCOMPLETE` | Env/pengaturan belum diisi |
| `down` | `TIMEOUT`, `UNREACHABLE` | Tidak merespons / tidak bisa dihubungi |
| `down` | `AUTH_REJECTED`, `HTTP_ERROR` | Provider/service menjawab 401/403 atau error lain (`http_status`). Isi respons provider tidak diteruskan |
| `down` | `KEY_UNREADABLE` | API key tersimpan tidak bisa didekripsi (`SETTINGS_ENCRYPTION_KEY` hilang/berubah) |

---

## Kode error

| HTTP | `code` | Arti |
| --- | --- | --- |
| 400 | `VALIDATION_ERROR` | Body, path, atau query tidak valid (lihat `details`) |
| 400 | `BAD_REQUEST` | Body bukan JSON/multipart yang valid, terlalu besar, atau upload terputus |
| 401 | `UNAUTHENTICATED` | Belum login atau sesi kedaluwarsa |
| 401 | `INVALID_CREDENTIALS` | Email atau password salah |
| 403 | `FORBIDDEN` | Role tidak diizinkan (mis. dosen memanggil `/api/users`) |
| 403 | `INVALID_ORIGIN` | Header `Origin` tidak diizinkan (CSRF) |
| 404 | `NOT_FOUND` | Route tidak ada |
| 404 | `EXAM_NOT_FOUND`, `QUESTION_NOT_FOUND`, `ANSWER_SHEET_NOT_FOUND` | Data tidak ada atau bukan milik Anda |
| 404 | `QUESTION_PAPER_NOT_FOUND`, `ANSWER_SHEET_FILE_NOT_FOUND` | File belum diunggah |
| 409 | `STUDENT_EXISTS`, `SHEETS_NOT_VERIFIABLE`, `QUESTION_PAPER_MISSING` | NIM sudah ada / verifikasi massal ditolak (`details` per lembar) / ekstraksi tanpa PDF soal |
| 409 | `EMAIL_TAKEN`, `EXAM_CODE_TAKEN`, `QUESTION_NUMBER_TAKEN`, `QUESTION_TYPE_IN_USE`, `ANSWER_SHEET_EXISTS`, `ANSWER_SHEET_NOT_GRADED` | Konflik dengan data yang ada |
| 409 | `EXAM_CODE_MISSING`, `EXAM_ALREADY_GRADED`, `ANSWER_SHEET_HAS_FILE`, `ANSWER_SHEET_VERIFIED`, `UPLOAD_CONFLICT` | Upload atau koreksi jawaban tidak bisa diproses dalam kondisi data saat ini |
| 413 | `FILE_TOO_LARGE` | File melebihi batas (`details.max_bytes`). nginx juga bisa menjawab 413 (HTML) jika melebihi `client_max_body_size` |
| 415 | `UNSUPPORTED_MEDIA_TYPE`, `UNSUPPORTED_FILE_TYPE` | Bukan `multipart/form-data`, atau jenis file salah |
| 422 | `UNKNOWN_STUDENT` | NIM tidak terdaftar di tabel `students` |
| 422 | `INVALID_PDF` | PDF rusak dan tidak bisa dibuka |
| 422 | `INVALID_FILENAME`, `EXAM_CODE_MISMATCH`, `INVALID_ZIP`, `ZIP_TOO_MANY_FILES`, `ZIP_TOO_LARGE` | Nama atau isi file upload tidak sesuai aturan |
| 422 | `INVALID_ANSWER_KEY`, `INVALID_CSV_HEADER`, `INVALID_CSV`, `EMPTY_ANSWER_KEY`, `TOO_MANY_QUESTIONS` | CSV kunci jawaban tidak valid |
| 422 | `QUESTION_TYPE_NOT_ENABLED`, `INVALID_CHOICE` | Tipe soal tidak dicentang di ujian / kunci pilgan bukan A–E |
| 422 | `SCORE_ABOVE_POINTS` | Nilai dosen melebihi bobot soal |
| 409 | `AI_PROVIDER_INCOMPLETE` | Provider AI belum lengkap untuk diaktifkan (`details.missing`) |
| 409 | `AI_PROVIDER_NOT_CONFIGURED`, `AI_PROVIDER_UNSUPPORTED`, `AI_PROVIDER_KEY_UNREADABLE`, `EXAM_HAS_NO_ANSWER_KEY`, `NOTHING_TO_GRADE` | Penilaian otomatis tidak bisa dimulai |
| 503 | `SETTINGS_ENCRYPTION_NOT_CONFIGURED` | `SETTINGS_ENCRYPTION_KEY` belum diisi, API key tidak bisa disimpan |
| 429 | `TOO_MANY_REQUESTS` | Terlalu banyak percobaan login (lihat header `Retry-After`) |
| 500 | `INTERNAL_ERROR` | Error di server (detail hanya di log server) |
| 502 | `STORAGE_UNAVAILABLE` | S3 gagal dihubungi (detail hanya di log server) |
| 502 | `EXTRACTION_FAILED` | AI gagal membaca PDF soal (`details.reason`) |
| 503 | `AI_PROVIDER_NOT_CONFIGURED`, `AI_PROVIDER_UNAVAILABLE` | Hanya dari `GET /api/health/ai` |
| 503 | `DATABASE_UNAVAILABLE` | Database tidak bisa dihubungi |
| 503 | `STORAGE_NOT_CONFIGURED` | `S3_BUCKET` belum diisi di server |

---

## Testing dengan Postman

Koleksi siap pakai: [`backend/postman/SiPinter.postman_collection.json`](https://github.com/IlkhamAbdillah/SiPinter/blob/main/backend/postman/SiPinter.postman_collection.json).

1. Jalankan database dan API:
   ```bash
   npm run db:up
   npm run db:migrate
   npm run db:seed      # opsional: reset data contoh
   npm run dev          # atau npm run dev:api
   ```
2. Di Postman: **Import** → pilih file koleksi di atas. Gunakan **Postman Desktop**. Postman versi web tidak bisa mengakses `localhost` tanpa Postman Agent.
3. Jalankan **1. Auth → Login (dosen)**. Postman otomatis menyimpan cookie `sipinter_session` untuk `localhost` (bisa dilihat lewat tombol **Cookies** di bawah tombol Send) dan mengirimnya di request berikutnya.
4. Jalankan request lain. Request "Buat ujian", "Buat soal", dan "Daftarkan lembar jawaban" menyimpan id baru ke variabel koleksi (`examId`, `questionId`, `sheetId`), sehingga request sesudahnya otomatis memakai data tersebut.
5. Untuk menjalankan semuanya sekaligus: klik kanan koleksi → **Run collection**. Folder 0–6 membuat ujian uji coba lalu menghapusnya kembali di folder **6. Cleanup**. Setiap request punya test yang mengecek status HTTP.
6. Folder **7. Admin (opsional)** login sebagai admin dan **benar-benar membuat akun baru** setiap kali dijalankan.

Variabel koleksi (tab **Variables** pada koleksi):

| Variabel | Default |
| --- | --- |
| `baseUrl` | `http://localhost:4000` |
| `lecturerEmail` | `budi.santoso@example.com` |
| `adminEmail` | `andi.pratama@example.com` |
| `password` | `sipinter-dev` (password seed development) |
| `examId`, `questionId`, `sheetId` | diisi otomatis |

Tips:

- **Ganti user**: jalankan Logout, lalu Login dengan email lain (ubah variabel `lecturerEmail`, mis. ke `siti.rahmawati@example.com` untuk mencoba akses ujian milik dosen lain → `404`).
- **`401 UNAUTHENTICATED`**: cookie belum tersimpan atau sesi habis. Login ulang.
- **`403 INVALID_ORIGIN`**: Anda menambahkan header `Origin` yang tidak sesuai `APP_ORIGIN`. Hapus header itu atau isi `http://localhost:3000`.
- Membuat request manual: pilih method dan URL `{{baseUrl}}/api/...`; untuk body pilih **Body → raw → JSON**.
- Koleksi juga bisa dijalankan dari terminal: `npx newman run backend/postman/SiPinter.postman_collection.json --folder "1. Auth" --folder "3. Exams"`.

[Kembali ke beranda](../index.html)
