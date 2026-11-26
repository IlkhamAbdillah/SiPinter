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

Setiap run disimpan di `results/<nama>-<waktu>/` (`predictions.jsonl` + `summary.json`).

## 3. Bandingkan

```powershell
.venv\Scripts\python -m ocr_eval.compare --latest
```

Menghasilkan tabel markdown (CER terbaik di atas) yang bisa langsung ditempel ke laporan.

## Cara membaca metrik

- **CER** (*character error rate*): jumlah edit karakter ÷ panjang acuan. Angka utama. Mode `strict` menghitung huruf besar/kecil dan tanda baca.
- **CER loose**: huruf kecil semua, tanpa tanda baca. Lebih dekat dengan kebutuhan penilaian esai (kata kunci/kemiripan makna).
- **WER**: sama, tetapi per kata.
- Nilai dihitung secara *micro-average* (total edit ÷ total karakter di seluruh set), jadi halaman panjang berbobot lebih besar.
- Request yang gagal dihitung sebagai transkripsi kosong (CER 1.0) dan muncul di kolom `errors`. Jika ada error, jalankan ulang.
- Markdown/HTML dari keluaran model dibuang sebelum penilaian.
