---
layout: default
title: Rencana Demo (Laptop)
---

# Rencana Demo: Model AI di Laptop Teman

Aplikasi (database, backend, frontend) berjalan di **laptop demo**. Model AI berjalan di **laptop teman** (GPU 12 GB atau lebih) dan dipanggil langsung oleh backend. Tidak ada AI service Python; alurnya dijelaskan di [Arsitektur Sistem](architecture.html).

| Peran | Model | Lokasi | Base URL (provider `self_hosted`) |
|---|---|---|---|
| Utama (rencana) | `qwen2.5vl:7b` | Ollama di laptop teman | `http://<IP-Tailscale>:11434/v1` |
| Cadangan (rencana) | `nvidia/nemotron-3.5-super-vl:free` | OpenRouter | `https://openrouter.ai/api/v1` + API key |

> **OpenRouter tidak bisa meneruskan request ke laptop teman.** OpenRouter hanya menyediakan model yang di-host perusahaan lain. Kedua laptop dihubungkan dengan Tailscale.
>
> **Privasi:** jangan kirim lembar jawaban mahasiswa asli ke OpenRouter. Pakai lembar buatan tim.

Kedua model belum dibandingkan. Perbandingannya dijalankan dengan preset `qwen2.5-vl-7b` dan `nemotron-vl-free` di folder `ml/` (`ocr_eval.run` dan `ocr_eval.grade_probe`).

## Laptop teman

1. Pasang Ollama dan Tailscale, lalu `ollama pull qwen2.5vl:7b`.
2. `setx OLLAMA_HOST "0.0.0.0:11434"` dan `setx OLLAMA_CONTEXT_LENGTH 8192`, lalu tutup dan buka lagi Ollama.
3. Ollama tidak punya password: izinkan di firewall hanya untuk jaringan privat, jangan pakai tunnel publik.

## Laptop demo

1. `npm run db:up`, `npm run db:migrate`, lalu `npm run dev` ([how-to-run](how-to-run.html)).
2. Isi `SETTINGS_ENCRYPTION_KEY` di `backend/.env` (wajib untuk menyimpan API key OpenRouter).
3. Masuk sebagai admin → **Pengaturan** → provider self-hosted: isi base URL dan model, tes koneksi, aktifkan.

## Checklist hari demo

- [ ] Kedua laptop dicolok ke listrik dan terhubung di Tailscale.
- [ ] Nilai satu lembar sebelum mulai, supaya model sudah termuat di GPU.
- [ ] Siapkan satu ujian dengan lembar yang **sudah dinilai**, untuk berjaga-jaga.
- [ ] Jika laptop teman bermasalah: ganti base URL, model, dan API key di Pengaturan ke OpenRouter (gratis: 20 request/menit, 50/hari jika kredit yang pernah dibeli di bawah 10). Satu lembar memakai 1 request per halaman + 1 per jawaban isian/uraian.
