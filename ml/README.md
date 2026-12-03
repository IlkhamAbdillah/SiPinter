# ML — Evaluasi OCR SiPinter

Alat untuk mengukur seberapa akurat model OCR membaca **lembar jawaban tulisan tangan mahasiswa kita sendiri**, sebelum dan sesudah fine-tuning. Hasilnya berupa CER/WER, kecepatan, dan estimasi biaya per 1000 halaman, sehingga model bisa dibandingkan secara adil.

> **Privasi:** scan lembar jawaban adalah data pribadi mahasiswa. Folder `ml/data/` dan `ml/results/` di-*ignore* oleh git: jangan pernah di-commit, dan jangan pakai NIM/nama sebagai id.

## Setup

```powershell
cd ml
python -m venv .venv
.venv\Scripts\python -m pip install -r requirements.txt
.venv\Scripts\python -m pytest -q
```

## 0. Data publik (baseline sementara)

Belum ada dataset publik berisi lembar jawaban ujian tulisan tangan berbahasa Indonesia. Sampai kita punya scan sendiri (bagian 1), dua set publik ini dipakai untuk **peringkat model sementara**:

| Set | Isi | Lisensi | Menguji |
|---|---|---|---|
| `openhand-ind` | Teks Indonesia, tulisan tangan **sintetis** (1 baris s.d. satu paragraf), [to-be/OpenHand-Synth](https://huggingface.co/datasets/to-be/OpenHand-Synth) | CC BY 4.0, wajib atribusi: Toon Beerten | bahasa Indonesia, banyak baris |
| `iam-line` | Tulisan tangan **asli** bahasa Inggris, satu baris per sampel, [Teklia/IAM-line](https://huggingface.co/datasets/Teklia/IAM-line) | MIT | goresan pena asli |

```powershell
.venv\Scripts\python -m pip install datasets
.venv\Scripts\python -m ocr_eval.fetch_public --dataset openhand-ind --n 150   # ± 3 menit (men-stream split test)
.venv\Scripts\python -m ocr_eval.fetch_public --dataset iam-line --n 150
```

Hasilnya di `data/openhand-ind/` dan `data/iam-line/` dengan format yang sama seperti bagian 1, plus `source.json` (sumber, lisensi, seed). Sampel dipilih acak tapi tetap sama untuk `--seed` yang sama. Teks IAM dirapikan dulu (`bedroom .` → `bedroom.`) supaya CER strict tidak menghukum tanda baca normal.

> Peringkat dari data ini **sementara**: OpenHand bukan tulisan asli, IAM bukan bahasa Indonesia. Konfirmasi 2–3 model teratas dengan scan asli (bagian 1).

## 1. Siapkan set evaluasi

Kumpulkan **50–100 halaman** asli (beberapa penulis berbeda, jawaban esai), simpan PDF-nya di folder lokal, lalu:

```powershell
.venv\Scripts\python -m ocr_eval.prepare --pdf-dir D:\scan\uts-if101 --prefix uts-if101 --out data/eval
```

Ini membuat `data/eval/images/*.png`, `data/eval/labels.jsonl` (teks masih kosong), dan `data/eval/id_map.csv` (pemetaan id → nama file asli, tetap lokal).

### Format `labels.jsonl`

Satu baris = satu sampel (lihat [`examples/labels.example.jsonl`](examples/labels.example.jsonl)):

```json
{"id": "uts-if101-001-p1", "image": "images/uts-if101-001-p1.png", "text": "1. Energi kinetik adalah ...", "kind": "page", "writer": "uts-if101-w001"}
```

| Field | Wajib | Keterangan |
|---|---|---|
| `id` | ya | unik dan anonim |
| `image` | ya | path relatif terhadap folder evaluasi (PNG/JPEG/WebP) |
| `text` | ya | transkripsi acuan; `""` = belum dilabeli (dilewati saat evaluasi) |
| `kind` | tidak | `page` (default), `region` (potongan satu jawaban), `line` |
| `writer` | tidak | id penulis anonim |

### Aturan transkripsi (penting agar skor konsisten)

- Tulis **persis seperti yang tertulis**, termasuk salah eja. Jangan dibetulkan.
- Pertahankan baris baru (`\n`); spasi berlebih tidak berpengaruh.
- Kata yang **tidak terbaca oleh manusia** → tulis `[?]`. Kata itu tidak dihitung saat penilaian.
- Coretan yang dicoret mahasiswa tidak ditulis.

## 2. Jalankan model

Model dilayani lewat **vLLM** (endpoint kompatibel OpenAI), sama seperti nanti di produksi. vLLM butuh GPU NVIDIA di Linux: gunakan **WSL2** di laptop, Kaggle/Colab, atau Modal/RunPod.

| Model | GPU | Di mana |
|---|---|---|
| `lightonocr-3`, `lightonocr-2-base`, `qwen3-vl-2b` | 8 GB cukup | laptop (WSL2) |
| `qwen3-vl-4b` | 16 GB | Kaggle (T4) / RunPod |
| `chandra-2` | 24 GB | RunPod (L4/A10) |

**Laptop (WSL2).** Python bawaan Ubuntu bisa terlalu baru untuk vLLM, jadi pakai venv Python 3.12 lewat [uv](https://docs.astral.sh/uv/):

```bash
# di dalam WSL (wsl -d Ubuntu)
curl -LsSf https://astral.sh/uv/install.sh | sh
uv venv ~/vllm-env --python 3.12 && source ~/vllm-env/bin/activate
uv pip install vllm

# Triton butuh compiler C. Tanpa sudo (apt install gcc), pakai Zig dari pip:
uv pip install ziglang
mkdir -p ~/bin && printf '#!/bin/sh\nexec %s -m ziglang cc "$@"\n' "$(which python)" > ~/bin/zigcc && chmod +x ~/bin/zigcc
export CC=~/bin/zigcc    # setiap kali sebelum `vllm serve`
```

Jalankan satu model saja dalam satu waktu (perintah `serve` dari `--list` sudah memuat `--gpu-memory-utilization 0.85 --max-model-len 8192` agar muat di 8 GB). WSL2 meneruskan `localhost:8000` ke Windows, jadi `ocr_eval.run` tetap dijalankan dari venv Windows. Jika port 8000 sudah dipakai (mis. container Docker lain), tambahkan `--port 8001` pada `vllm serve` dan `--base-url http://localhost:8001/v1` pada `ocr_eval.run`. Start pertama lambat (unduh bobot + kompilasi kernel); berikutnya lebih cepat.

**Cloud.** Clone repo di notebook/pod, jalankan server dan `ocr_eval.run` di sana, lalu bawa pulang folder `results/<run>/`. Atau bawa pulang `predictions.jsonl` saja dan nilai di laptop dengan `--model file --predictions-file ...`. Data publik boleh diunggah ke cloud; **scan mahasiswa tidak**.

```powershell
.venv\Scripts\python -m ocr_eval.run --list     # daftar preset + perintah serve
```

Di mesin GPU, jalankan server sesuai perintah `serve` dari `--list`, misalnya:

```bash
vllm serve lightonai/LightOnOCR-3-1B --limit-mm-per-prompt '{"image": 1}' --mm-processor-cache-gb 0 --no-enable-prefix-caching
```

Lalu:

```powershell
.venv\Scripts\python -m ocr_eval.run --model lightonocr-3 --data data/eval --concurrency 8 --gpu-price-per-hour 0.80
```

| Opsi | Kegunaan |
|---|---|
| `--limit 5` | uji coba cepat pada 5 sampel |
| `--base-url` | endpoint lain (default `http://localhost:8000/v1`) |
| `--model-id` | ganti id model, mis. checkpoint hasil fine-tuning |
| `--prompt` | ganti prompt preset |
| `--api-key-env OPENROUTER_API_KEY` | ambil API key dari environment variable (jangan tulis key di perintah) |
| `--model file --predictions-file x.jsonl --name nama` | menilai prediksi yang dibuat di tempat lain (`{"id", "prediction"}` per baris) |
| `--gpu-price-per-hour` | harga GPU (USD/jam) untuk estimasi biaya per 1000 halaman |
| `--no-guard` | nilai keluaran mentah, tanpa *guard* (lihat di bawah) |

**Guard keluaran** ([`ocr_eval/guard.py`](ocr_eval/guard.py), aktif secara default). Model OCR kadang rusak dengan dua cara: (1) *loop*, mengulang karakter/frasa sampai batas token; (2) *komentar*, menambahkan paragraf `Note: ...` setelah transkripsi. Guard:

- membatasi `max_tokens` sesuai `kind` (`line` 256, `region` 1024, `page` 4096) agar loop berhenti cepat;
- jika ada loop, mengulang request sekali dengan `repetition_penalty 1.1`; bila masih loop, bagian yang berulang dipadatkan menjadi satu salinan;
- membuang paragraf `Note:` di akhir keluaran.

Sampel yang disentuh guard tercatat di kolom `guard` pada `predictions.jsonl` dan dihitung di kolom `guarded` pada tabel perbandingan. AI service nanti memakai modul yang sama.

Setiap run disimpan di `results/<nama>-<waktu>/` (`predictions.jsonl` + `summary.json`).

## 3. Bandingkan

```powershell
.venv\Scripts\python -m ocr_eval.compare --latest
```

Menghasilkan tabel markdown (CER terbaik di atas) yang bisa langsung ditempel ke laporan.

### Hasil baseline

Laptop RTX 4060 8 GB (WSL2, vLLM 0.34), 150 sampel per set, `--concurrency 8`, guard aktif, 2 Desember 2026.

| Model | Data | CER | CER loose | WER | s/sample | guarded | CER tanpa guard |
|---|---|---|---|---|---|---|---|
| **lightonocr-3** | iam-line | **4.36%** | 3.23% | 14.80% | 1.40 | 0 | 4.41% |
| lightonocr-2-base | iam-line | 4.52% | 3.54% | 15.06% | 1.53 | 0 | 4.49% |
| qwen3-vl-2b | iam-line | 5.00% | 3.88% | 16.01% | 1.53 | 1 | 64.45% |
| **lightonocr-3** | openhand-ind | **3.89%** | 3.54% | 15.83% | 2.46 | 1 | 17.26% |
| qwen3-vl-2b | openhand-ind | 4.09% | 3.82% | 14.52% | 2.86 | 0 | 4.01% |
| lightonocr-2-base | openhand-ind | 4.30% | 3.98% | 17.00% | 2.81 | 1 | 18.71% |

**Bacaan:**

- Tanpa guard, perbedaan besar datang dari **1–2 keluaran rusak** per set: loop (`100000…` sepanjang 3.800 karakter) atau paragraf komentar `Note: ...`. Dengan guard, ketiga model berada di CER ± 4–5%.
- Loop Qwen sudah hilang dengan *retry* saja (`repetition_penalty`); komentar LightOn dibuang oleh aturan teks.
- **Pilihan: `lightonocr-3`** (terbaik di kedua set, muat di 8 GB dengan konteks penuh, Apache-2.0). `lightonocr-2-base` adalah checkpoint resmi untuk fine-tuning (arsitektur sama), jadi dipakai untuk bagian training lalu dibandingkan dengan `lightonocr-3`.
- `qwen3-vl-2b` hanya muat di 8 GB dengan cache kecil (lihat `--list`).
- Kecepatan antar-run bisa bergeser ± 50% (suhu GPU, kompilasi ulang), jadi jangan menyimpulkan dari selisih kecepatan kecil.
- Hasil ini **sementara** (OpenHand sintetis, IAM bahasa Inggris). Konfirmasi dengan 20–30 halaman tulisan tangan tim.

## Cara membaca metrik

- **CER** (*character error rate*): jumlah edit karakter ÷ panjang acuan. Angka utama. Mode `strict` menghitung huruf besar/kecil dan tanda baca.
- **CER loose**: huruf kecil semua, tanpa tanda baca. Lebih dekat dengan kebutuhan penilaian esai (kata kunci/kemiripan makna).
- **WER**: sama, tetapi per kata.
- Nilai dihitung secara *micro-average* (total edit ÷ total karakter di seluruh set), jadi halaman panjang berbobot lebih besar.
- Request yang gagal dihitung sebagai transkripsi kosong (CER 1.0) dan muncul di kolom `errors`. Jika ada error, jalankan ulang.
- Markdown/HTML dari keluaran model dibuang sebelum penilaian.
