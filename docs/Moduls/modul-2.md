---
layout: default
title: Modul 2 - SDLC Pengembangan Produk
nav_order: 3
parent: Modul
---

## Modul 2 - SDLC & Git

## LAB 2.3: GitHub Page Kelompok

### Konfigurasi GitHub Pages (`docs/_config.yml`)
Berikut adalah konfigurasi dasar Jekyll untuk membangun situs dokumentasi proyek SiPinter:

```yaml
theme: jekyll-theme-minimal
title: SiPinter
description: Website Project SiPinter
```

---

## LAB 2.4: Merancang SDLC Pengembangan Produk

### 1. Metodologi SDLC
* **Metodologi yang digunakan:** Agile Scrum Model
* **Alasan pemilihan metodologi:**  
  Kami memilih Scrum karena fitur utama SiPinter (OCR dan penilaian esai berbasis AI) tidak akan langsung sempurna di awal. Pada proses pengembangannya nanti, pasti akan ada banyak kasus format jawaban yang berbeda-beda yang dapat membuat AI salah membaca atau salah menilai. Oleh karena itu, kami membutuhkan metodologi yang membolehkan kami untuk terus mencoba, mengecek hasilnya, lalu memperbaiki modelnya sedikit demi sedikit, bukan hanya sekali jadi di awal.  

  Selain itu, karena sistem ini mengandalkan dosen/asdos untuk mengecek dan mengoreksi hasil kerja AI (*human-in-the-loop*), kami perlu secara berkala meminta umpan balik (*feedback*) dari mereka. Dengan Scrum, di setiap *sprint* kami dapat melakukan uji coba fitur, mendengarkan masukan dari dosen/asdos, dan langsung memperbaikinya di *sprint* berikutnya. Proses ini jauh lebih fleksibel dan tidak kaku dibandingkan metodologi tradisional yang mengharuskan satu fase selesai seluruhnya sebelum berlanjut ke fase berikutnya.

### 2. Perancangan Tahap 1–3 SDLC

#### a. Tujuan Produk
Menyediakan platform berbasis *cloud* yang mengotomatisasi ekstraksi, evaluasi, dan penilaian hasil ujian mahasiswa menggunakan teknologi OCR dan AI. Platform ini menggunakan pendekatan *human-in-the-loop* agar dosen dan asisten dosen tetap memegang kendali penuh untuk memvalidasi hasil ekstraksi dan penilaian. Harapannya, dengan adanya platform ini proses koreksi massal menjadi lebih cepat namun tetap akurat, efisien, dan objektif.

#### b. Pengguna Potensial dan Kebutuhannya
* **Dosen pengampu mata kuliah:** Membutuhkan sistem yang dapat membantu mengoreksi ujian mahasiswa dalam jumlah besar secara cepat tanpa kehilangan kontrol atas akurasi nilai akhir.
* **Asisten dosen (asdos):** Membantu proses *cross-check* dan validasi hasil ekstraksi teks serta penilaian esai sebelum nilai difinalisasi oleh dosen.

#### c. Use Case Diagram
Interaksi aktor dengan sistem dirancang sebagai berikut:

![Use Case Diagram SiPinter](images/UseCaseDiagram.png)

#### d. Functional Requirements

| ID | Fitur | Deskripsi |
| :--- | :--- | :--- |
| **FR 1** | **Login Pengguna** | Sistem harus memungkinkan dosen/asdos masuk ke aplikasi menggunakan email dan password. |
| **FR 2** | **Upload Dokumen Massal** | Sistem harus memfasilitasi unggah dokumen PDF secara massal (lembar soal, kunci jawaban, lembar kerja mahasiswa). |
| **FR 3** | **OCR & Ekstraksi Teks** | Sistem otomatis harus memindai dokumen dengan OCR untuk mengidentifikasi format jawaban PG dan esai, lalu mengekstraksi teks soal, jawaban, dan kata kunci relevan. |
| **FR 4** | **Koreksi Manual (*Human-in-the-loop*)** | Sistem harus memungkinkan pengguna mengedit/mengoreksi hasil ekstraksi sebelum masuk ke tahap penilaian. |
| **FR 5** | **Penilaian Otomatis Pilihan Ganda** | Sistem harus mencocokkan jawaban mahasiswa dengan kunci jawaban secara eksak (logika benar/salah mutlak). |
| **FR 6** | **Verifikasi & Finalisasi Nilai** | Sistem harus memungkinkan pengguna memverifikasi seluruh hasil koreksi sebelum nilai difinalisasi. |
| **FR 7** | **Unduh Rekapitulasi Nilai** | Sistem harus menghasilkan dan menyediakan unduhan rekap nilai akhir dalam format *spreadsheet*. |

#### e. Entity Relationship Diagram (ERD)
Struktur basis data relasional untuk SiPinter terdiri dari 6 entitas utama:

![Entity Relationship Diagram SiPinter](images/ERD.png)

#### f. Low-Fidelity Wireframe

Rancangan awal antarmuka SiPinter dibuat di Figma dan mengikuti alur kerja dosen: unggah dokumen, tinjau hasil OCR, nilai, lalu unduh rekap.

**Dashboard dan Upload Dokumen**

![Wireframe Dashboard dan Upload Dokumen](images/Lo-Fi-12.png)

**Review & Koreksi OCR dan Penilaian AI**

![Wireframe Review & Koreksi OCR dan Penilaian AI](images/Lo-Fi-34.png)

**Rekapitulasi Nilai**

![Wireframe Rekapitulasi Nilai](images/Lo-Fi-5.png)

#### g. Gantt-Chart Pengerjaan Proyek (1 Semester / 12 Pertemuan)

| Kegiatan | P1 | P2 | P3 | P4 | P5 | P6 | P7 | P8 | P9 | P10 | P11 | P12 |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **Brainstorming & Planning** | █ | | | | | | | | | | | |
| **Requirement Analysis** | | █ | | | | | | | | | | |
| **Wireframe & UI/UX** | | █ | █ | | | | | | | | | |
| **Setup Database, Docker, Kubernetes** | | | █ | █ | | | | | | | | |
| **Develop AI (OCR, NLP Scoring)** | | | | █ | █ | █ | | | | | | |
| **Develop Backend (Auth, API, Logic)** | | | | | | █ | █ | | | | | |
| **Frontend Dashboard + Integration** | | | | | | | | █ | █ | █ | | |
| **Testing & Deployment** | | | | | | | | | | | █ | █ |

---

## LAB 2.5: Pemanfaatan Project Management Tools

### Breakdown Proyek: SiPinter

| Judul Subproyek | Actionable | Deliverable | Keterangan |
| :--- | :--- | :--- | :--- |
| **Wireframe & UI/UX** | • Membuat desain *low-fidelity* (LoFi) dan alur pengguna (upload dokumen, halaman koreksi).<br>• Membuat desain *high-fidelity* (HiFi) dan *prototype*. | • Desain LoFi dan User Flow.<br>• Prototype desain HiFi. | • Dikerjakan di Figma untuk kolaborasi antar anggota tim.<br>• Memerhatikan kemudahan koreksi manual (*human-in-the-loop*) saat interaksi. |
| **Front-End Dashboard** | • Melakukan *slicing* desain dari Figma ke kode, termasuk halaman perbandingan & koreksi.<br>• Mengintegrasikan Frontend dengan API backend. | • Responsivitas halaman.<br>• Web app fungsional. | • Memastikan halaman antarmuka statis yang responsif.<br>• Memastikan status *"sedang memproses OCR/AI"* terlihat jelas oleh dosen. |
| **Pengembangan Model AI/OCR** | • Mengumpulkan dan menyiapkan sampel lembar soal, kunci jawaban, dan lembar kerja mahasiswa untuk pengujian.<br>• Membuat skrip OCR untuk membaca dan mem-*parse* dokumen PDF (soal, kunci, jawaban mahasiswa). | • Dataset uji siap pakai (PDF beragam format).<br>• Skrip ekstraksi teks otomatis. | • Akurasi harus diuji dengan berbagai kualitas hasil *scan*. |
| **Setup Database & Backend** | • Membuat skema database sesuai ERD.<br>• Mengembangkan REST API untuk otentikasi, upload dokumen massal, dan integrasi dengan modul OCR/AI. | • Database yang sudah beroperasi.<br>• Dokumentasi API dan *source code* backend. | - |
| **Testing & Deployment** | • Melakukan UAT (*User Acceptance Testing*) terhadap akurasi OCR dan penilaian esai.<br>• Mendeploy database, API backend, dan frontend ke *cloud server*. | • Laporan bug/hasil evaluasi.<br>• URL web app SiPinter yang bisa diakses publik. | - |

### Konfigurasi GitHub Actions (`.github/workflows/main.yml`)
Untuk mengotomatisasi proses *build* dan *deployment* dokumentasi ke GitHub Pages setiap kali ada perubahan yang di-*push* ke *branch* `main`, digunakan konfigurasi *workflow* berikut:

```yaml
name: Deploy SiPinter

on:
  push:
    branches:
      - main

permissions:
  contents: read
  pages: write
  id-token: write

jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - name: Checkout
        uses: actions/checkout@v6

      - name: Setup Pages
        uses: actions/configure-pages@v5

      - name: Build Jekyll
        uses: actions/jekyll-build-pages@v1
        with:
          source: ./docs
          destination: ./_site

      - name: Upload artifact
        uses: actions/upload-pages-artifact@v4
        with:
          path: ./_site

  deploy:
    runs-on: ubuntu-latest
    needs: build
    environment:
      name: github-pages
      url: ${{ steps.deployment.outputs.page_url }}
    steps:
      - name: Deploy to GitHub Pages
        id: deployment
        uses: actions/deploy-pages@v4
```

**Penjelasan GitHub Action:**  
GitHub Action ini mengotomatisasi proses *build* menggunakan Jekyll dari direktori `./docs` dan melakukan *deployment* website dokumentasi SiPinter ke GitHub Pages secara otomatis setiap kali terdapat perubahan yang di-*push* ke *branch* `main` pada repository.