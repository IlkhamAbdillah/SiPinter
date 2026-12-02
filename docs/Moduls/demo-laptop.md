---
layout: default
title: Rencana Demo (Laptop)
---

# Rencana Demo: Semua di Laptop

Untuk demo kelas, **seluruh SiPinter berjalan di satu laptop** (RTX 4060 8 GB, Windows + WSL2), termasuk model OCR. Alasannya:

- EC2 free tier tidak punya GPU. EC2 GPU (mis. `g4dn.xlarge`, ± $0,74/jam) di akun free trial terbentur kuota GPU 0 dan kredit yang terbatas.
- Laptop sudah terbukti menjalankan vLLM + LightOnOCR-3 (± 1–2,5 detik per sampel, lihat [`ml/README.md`](https://github.com/IlkhamAbdillah/SiPinter/tree/main/ml)).
- Tidak bergantung pada Wi-Fi kampus, port forwarding, atau AWS saat demo.

Deployment EC2 (nginx + frontend + backend) tetap ada dan tetap bisa ditunjukkan; hanya bagian AI yang memerlukan laptop.

## 1. Komponen dan port

| Komponen | Cara jalan | Alamat |
|---|---|---|
| PostgreSQL + S3 mock | `npm run db:up` ([how-to-run](how-to-run.html)) | `localhost:5433`, `localhost:9090` |
| Backend (Express) | `npm run dev` | `localhost:4000` |
| Frontend (Next.js) | `npm run dev` | `localhost:3000` |
| AI service (FastAPI) | `uvicorn` dari venv Windows | `localhost:8100` *(rencana)* |
| Server OCR (vLLM, LightOnOCR-3) | di WSL2, lihat `ml/README.md` | `localhost:8001/v1` |

> Port 8000 sengaja tidak dipakai: di laptop ini sudah dipakai container Docker proyek lain.

## 2. Aturan desain yang membuat demo ini aman

1. **Endpoint OCR dari konfigurasi, bukan di-hardcode.** AI service membaca:

   ```bash
   OCR_BASE_URL=http://localhost:8001/v1   # vLLM di WSL
   OCR_MODEL=lightonai/LightOnOCR-3-1B
   OCR_API_KEY=                            # kosong untuk vLLM lokal
   ```

   Semua backend OCR (vLLM lokal, API hosted, Chandra di RunPod) berbicara format OpenAI yang sama, jadi berpindah backend = ganti tiga variabel ini, tanpa ubah kode.
2. **Tanpa queue untuk demo.** Backend memanggil AI service langsung (HTTP), AI service memproses di *background task* lalu menulis `answers`/`scores` lewat endpoint internal backend. Queue/worker baru perlu kalau ada banyak berkas sekaligus.
3. **Data demo sudah disiapkan.** Satu ujian contoh (soal, kunci CSV, 3–5 lembar jawaban PDF tulisan tangan tim, bukan data mahasiswa) masuk ke seed atau folder `demo/`, supaya demo tidak bergantung pada mengetik ulang saat presentasi.

## 3. Cadangan (fallback)

| Masalah | Tindakan |
|---|---|
| vLLM gagal start / GPU kehabisan memori | Restart WSL (`wsl --shutdown`), jalankan ulang `vllm serve` |
| vLLM gagal dengan `Cubin file saved by TritonBundler not found` | Cache kompilasi basi (WSL menghapus `/tmp`). Di WSL: `rm -rf ~/.cache/vllm/torch_compile_cache /tmp/torchinductor_$USER`, lalu `vllm serve` lagi (start berikutnya lebih lama karena kompilasi ulang) |
| Laptop mati / terlalu panas | Ganti `OCR_BASE_URL`/`OCR_MODEL`/`OCR_API_KEY` ke API hosted (rencana, belum dipilih) |
| Semua gagal | Tampilkan hasil yang sudah dinilai sebelumnya (lembar berstatus `pending` dengan skor terisi) |

## 4. Checklist hari demo

- [ ] Laptop dicolok ke listrik (GPU jauh lebih lambat dengan baterai), aplikasi berat lain ditutup (WSL hanya dapat 7 GB RAM).
- [ ] 10 menit sebelum: `npm run db:up`, lalu `vllm serve` di WSL. Tunggu sampai `curl localhost:8001/v1/models` menampilkan model (start pertama lambat: kompilasi kernel).
- [ ] Jalankan AI service, backend, frontend.
- [ ] Uji satu lembar jawaban dari awal sampai skor muncul.
- [ ] Siapkan konfigurasi fallback (API hosted) di file `.env` terpisah.

## 5. Yang masih harus dibuat

| # | Pekerjaan | Pemilik |
|---|---|---|
| 1 | AI service FastAPI: unduh PDF dari S3, PDF → gambar, panggil OCR, kirim hasil | AI |
| 2 | Endpoint internal backend untuk menulis `answers` dan `scores` (dengan token internal) | Backend |
| 3 | Pengisian teks yang hilang (LLM) dan penilaian (pilihan ganda, jawaban singkat, esai) | AI |
| 4 | Halaman frontend hasil penilaian dan tombol "nilai sekarang" | Frontend |
| 5 | Data demo (lembar jawaban tulisan tangan tim) + skrip/perintah satu langkah untuk menyalakan semuanya | AI |
