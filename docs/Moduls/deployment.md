---
layout: default
title: Deployment ke EC2
---

# Deployment SiPinter ke AWS EC2

Produksi berjalan di satu instance EC2 sebagai tiga container Docker: **nginx** (image resmi `nginx:alpine`, konfigurasi disimpan di server), **frontend** (Next.js), dan **backend** (Express). Database memakai **AWS RDS**. Setiap push ke `main` otomatis di-deploy oleh GitHub Actions. Gambaran arsitekturnya ada di [Arsitektur Sistem](architecture.html#10-deployment).

## 1. Alur CI/CD

File: `.github/workflows/ci-cd.yml`.

| Pemicu | Job | Isi |
| --- | --- | --- |
| Push ke branch mana pun, pull request ke `main` | `backend`, `frontend` | `npm ci`, lint, typecheck, test (backend memakai PostgreSQL service di runner), build |
| Push ke `main` | sama seperti di atas, lalu `images` | Build image `backend` dan `frontend` lalu push ke `ghcr.io/<owner>/<repo>-<service>` dengan tag commit SHA dan `latest` |
| | `deploy` | SSH ke EC2, salin `docker-compose.yml`, `docker compose pull`, jalankan migrasi database, `docker compose up -d --wait`, reload nginx, hapus image lama |

Push ke branch fitur hanya menjalankan pengecekan; tidak pernah mem-build image atau men-deploy. Push yang hanya mengubah `docs/` tidak menjalankan workflow ini (dokumentasi dipublikasikan oleh `docs.yml`), sedangkan pull request selalu menjalankannya. Jika ada commit baru di branch atau PR yang sama, run sebelumnya dibatalkan; run di `main` selalu diselesaikan.

Jika satu test gagal, image tidak di-build dan server tidak disentuh. Image di-build di GitHub Actions, bukan di EC2, karena `next build` butuh RAM lebih dari yang dimiliki instance free tier.

Yang ada di server hanya:

```text
/opt/sipinter/
├── docker-compose.yml   # disalin otomatis oleh workflow
├── .env                 # ditulis otomatis: IMAGE_PREFIX dan IMAGE_TAG (commit yang sedang berjalan)
├── .env.production      # dibuat manual sekali: konfigurasi & secret backend
├── nginx/conf.d/        # dibuat manual sekali: konfigurasi nginx (lihat bagian 4)
└── certbot/www/         # webroot ACME untuk Let's Encrypt (sertifikat ada di /etc/letsencrypt di host)
```

Sebelum mengubah apa pun, workflow memeriksa bahwa `.env.production` dan `nginx/conf.d/*.conf` ada. Workflow juga berhenti jika ada container `sipinter-nginx` yang tidak dibuat oleh compose ini (mis. hasil `docker run` manual). Hapus sekali secara manual: `docker rm -f sipinter-nginx`.

## 2. Persiapan EC2 (sekali saja)

1. **Security group EC2**: inbound `22` (SSH) dan `80` (HTTP), nanti `443` (HTTPS). Port 3000/4000 **tidak** perlu dibuka; hanya Nginx yang menerima traffic dari luar.
2. **Security group RDS**: inbound `5432` hanya dari security group EC2.
3. **Pasang Docker** (contoh Amazon Linux 2023):
   ```bash
   sudo dnf install -y docker
   sudo systemctl enable --now docker
   sudo usermod -aG docker ec2-user      # logout & login lagi
   sudo mkdir -p /usr/local/lib/docker/cli-plugins
   sudo curl -SL https://github.com/docker/compose/releases/latest/download/docker-compose-linux-$(uname -m) \
     -o /usr/local/lib/docker/cli-plugins/docker-compose
   sudo chmod +x /usr/local/lib/docker/cli-plugins/docker-compose
   docker compose version
   ```
   Di Ubuntu: ikuti panduan resmi "Install Docker Engine on Ubuntu" (paket `docker-ce` + `docker-compose-plugin`).
4. **Swap** (disarankan untuk instance 1 GB RAM):
   ```bash
   sudo dd if=/dev/zero of=/swapfile bs=128M count=16 && sudo chmod 600 /swapfile
   sudo mkswap /swapfile && sudo swapon /swapfile
   echo '/swapfile swap swap defaults 0 0' | sudo tee -a /etc/fstab
   ```
5. **Folder aplikasi**: `/opt` milik root, jadi buat foldernya sekali dan serahkan ke user deploy (workflow berjalan tanpa `sudo`):
   ```bash
   sudo mkdir -p /opt/sipinter
   sudo chown -R ubuntu:ubuntu /opt/sipinter     # sesuaikan dengan EC2_USER
   ```
6. **Konfigurasi backend**: buat `/opt/sipinter/.env.production` dari [`.env.production.example`](https://github.com/IlkhamAbdillah/SiPinter/blob/main/.env.production.example), isi nilai asli, lalu `chmod 600 /opt/sipinter/.env.production`.
7. **Penyimpanan file (S3)**: lihat [bagian 2a](#2a-penyimpanan-file-s3).
8. **Database RDS**: deploy pertama otomatis menjalankan migrasi (dengan `MIGRATION_DATABASE_URL`). Setelah itu buat user aplikasi least-privilege (`backend/database/scripts/create-app-user.sql`, lihat README bagian AWS RDS) dan admin pertama:
   ```bash
   cd /opt/sipinter
   docker compose run --rm --no-deps backend node dist/db/create-user.js --name "Nama Admin" --email admin@kampus.ac.id --role admin
   ```

## 2a. Penyimpanan file (S3)

PDF soal dan lembar jawaban disimpan di bucket S3 (`sipinter-storage`, region `ap-southeast-1`), dengan key `exams/exam-<id>/question-paper/<uuid>.pdf` dan `exams/exam-<id>/answer-sheets/<NIM>/<uuid>.pdf`. Upload lewat backend (browser → nginx → Express → S3); browser hanya membaca file lewat URL presigned berumur 5 menit, jadi bucket **tidak** perlu CORS dan tetap privat.

1. **Bucket**: Block Public Access semua ON, Object Ownership *Bucket owner enforced*, enkripsi default SSE-S3, lifecycle *Delete incomplete multipart uploads* (7 hari).
2. **IAM role EC2** (`SiPinterEC2S3Role`, terpasang sebagai instance profile). Izin minimal:
   ```json
   {
     "Version": "2012-10-17",
     "Statement": [
       {
         "Effect": "Allow",
         "Action": ["s3:PutObject", "s3:GetObject", "s3:DeleteObject"],
         "Resource": "arn:aws:s3:::sipinter-storage/exams/*"
       },
       {
         "Effect": "Allow",
         "Action": "s3:ListBucket",
         "Resource": "arn:aws:s3:::sipinter-storage",
         "Condition": { "StringLike": { "s3:prefix": ["exams/*"] } }
       }
     ]
   }
   ```
   `ListBucket` dipakai saat menghapus ujian (semua file di `exams/exam-<id>/`).
3. **IMDSv2 hop limit 2**, agar container (bukan hanya host) bisa memakai role. Cek dari EC2: `docker run --rm amazon/aws-cli sts get-caller-identity` harus menampilkan `assumed-role/SiPinterEC2S3Role/...`. Jika gagal:
   ```bash
   aws ec2 modify-instance-metadata-options --instance-id <id> \
     --http-tokens required --http-put-response-hop-limit 2 --http-endpoint enabled
   ```
4. **`.env.production`**: `S3_BUCKET=sipinter-storage` dan `AWS_REGION=ap-southeast-1`. **Jangan** isi `AWS_ACCESS_KEY_ID`/`AWS_SECRET_ACCESS_KEY`; jika ada, SDK memakainya dan bukan role. Backend menolak start di produksi tanpa `S3_BUCKET`. Untuk halaman **Pengaturan** (admin), tambahkan juga `SETTINGS_ENCRYPTION_KEY` (hasil `openssl rand -base64 32`; simpan cadangannya, karena jika hilang/berubah semua API key AI harus diisi ulang) Opsional: tanpa key, API tetap jalan tetapi API key AI tidak bisa disimpan.
5. **nginx**: `client_max_body_size` harus lebih besar dari batas ZIP (lihat bagian 4).

Setelah mengubah `.env.production`: `docker compose up -d --force-recreate --wait backend && docker compose exec -T nginx nginx -s reload`.

## 3. Secret GitHub (sekali saja)

Di GitHub: **Settings → Secrets and variables → Actions**.

| Nama | Jenis | Isi |
| --- | --- | --- |
| `EC2_HOST` | Secret | IP publik / DNS EC2 (sebaiknya Elastic IP agar tidak berubah) |
| `EC2_USER` | Secret | User SSH, mis. `ec2-user` (Amazon Linux) atau `ubuntu` |
| `EC2_SSH_KEY` | Secret | Private key khusus deploy (lihat di bawah) |
| `EC2_KNOWN_HOSTS` | Secret | Output `ssh-keyscan -H <EC2_HOST>`; mencegah workflow terhubung ke server palsu |
| `EC2_APP_DIR` | Variable (opsional) | Folder aplikasi di server, default `/opt/sipinter` |

Membuat key khusus deploy (jangan pakai key `.pem` pribadi):

```bash
ssh-keygen -t ed25519 -f sipinter-deploy -N "" -C "github-actions-deploy"
ssh-copy-id -i sipinter-deploy.pub ec2-user@<EC2_HOST>     # atau tambahkan manual ke ~/.ssh/authorized_keys
cat sipinter-deploy                                          # isi untuk EC2_SSH_KEY
ssh-keyscan -H <EC2_HOST>                                     # isi untuk EC2_KNOWN_HOSTS
```

Job `deploy` memakai GitHub **environment** `production` (dibuat otomatis). Di **Settings → Environments → production** Anda bisa menambahkan *required reviewers* jika deploy perlu persetujuan manual.

Workflow login ke `ghcr.io` di server memakai `GITHUB_TOKEN` milik job (berlaku singkat) dan logout lagi setelah `pull`, sehingga tidak ada token permanen tersimpan di EC2.

## 4. Konfigurasi nginx (di server)

Nginx memakai image resmi, jadi konfigurasinya tidak ada di repository. Buat sekali di `/opt/sipinter/nginx/conf.d/sipinter.conf`. Di dalam jaringan Docker, frontend dan backend dipanggil dengan nama service-nya (`frontend:3000`, `backend:4000`); kedua port itu tidak dibuka ke luar.

**HTTP saja** (belum ada domain):

```nginx
server {
    listen 80;
    server_name _;
    client_max_body_size 110m;   # di atas batas ZIP (UPLOAD_MAX_ZIP_MB=100)

    location /.well-known/acme-challenge/ { root /var/www/certbot; }

    location /api/ {
        proxy_pass http://backend:4000;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        # Upload ZIP besar: beri waktu backend membongkar dan mengirim ke S3.
        proxy_read_timeout 300s;
        proxy_send_timeout 300s;
    }

    location / {
        proxy_pass http://frontend:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

**Dengan HTTPS** (domain sudah mengarah ke EC2, sertifikat ada di `/etc/letsencrypt/live/<domain>/`): ganti blok di atas dengan

```nginx
server {
    listen 80;
    server_name <domain>;
    location /.well-known/acme-challenge/ { root /var/www/certbot; }
    location / { return 301 https://$host$request_uri; }
}

server {
    listen 443 ssl;
    http2 on;
    server_name <domain>;
    ssl_certificate     /etc/letsencrypt/live/<domain>/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/<domain>/privkey.pem;
    client_max_body_size 110m;   # di atas batas ZIP (UPLOAD_MAX_ZIP_MB=100)

    location /api/ {
        proxy_pass http://backend:4000;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        # Upload ZIP besar: beri waktu backend membongkar dan mengirim ke S3.
        proxy_read_timeout 300s;
        proxy_send_timeout 300s;
    }

    location / {
        proxy_pass http://frontend:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

Menerbitkan sertifikat (nginx harus sudah jalan dengan konfigurasi HTTP di atas):

```bash
cd /opt/sipinter
docker run --rm -v /etc/letsencrypt:/etc/letsencrypt -v "$PWD/certbot/www:/var/www/certbot" \
  certbot/certbot certonly --webroot -w /var/www/certbot -d <domain>
```

Setelah mengubah konfigurasi: `docker compose exec nginx nginx -t && docker compose exec nginx nginx -s reload`. Setiap deploy juga me-reload nginx, karena container frontend/backend yang dibuat ulang bisa mendapat IP baru.

## 5. HTTPS dan cookie

Di produksi cookie sesi memakai `Secure` dan prefix `__Host-`, jadi **browser hanya menyimpannya lewat HTTPS**. Lewat `http://<ip-ec2>` login akan tampak berhasil tetapi sesi langsung hilang.

- **Sementara (tanpa domain)**: set `SECURE_COOKIES=false` dan `APP_ORIGIN=http://<ip-ec2>` di `.env.production`. Hanya untuk uji coba; password dan cookie lewat jaringan tanpa enkripsi.
- **Dengan domain**: arahkan DNS ke Elastic IP, terbitkan sertifikat (mis. Let's Encrypt/certbot), pakai konfigurasi HTTPS di bagian 4, buka port 443, lalu hapus `SECURE_COOKIES` dan set `APP_ORIGIN=https://<domain>`. Alternatif tanpa mengelola sertifikat di EC2: Cloudflare proxy atau AWS ALB + ACM di depan Nginx.

## 6. Operasional

Semua perintah dari `/opt/sipinter` di EC2:

| Ingin… | Perintah |
| --- | --- |
| Melihat status container | `docker compose ps` |
| Melihat log | `docker compose logs -f backend` (atau `frontend`, `nginx`) |
| Restart | `docker compose restart backend` |
| Rollback ke commit lama | ubah `IMAGE_TAG=<sha-lama>` di `.env`, lalu `docker compose pull && docker compose up -d` (migrasi tidak di-rollback) |
| Menjalankan migrasi manual | `docker compose run --rm --no-deps backend node dist/db/migrate.js` |

Image di GHCR bersifat private secara default. Untuk `pull` manual di server (mis. saat rollback), login dulu dengan Personal Access Token (scope `read:packages`), atau jadikan package public di halaman **Packages** GitHub.

## 7. Mencoba image produksi di komputer lokal

```bash
docker compose build                 # build image backend dan frontend dari source
```

`docker compose up` di lokal butuh `.env.production` dan database dengan TLS (aturan `NODE_ENV=production`). Untuk development sehari-hari tetap gunakan `npm run dev` ([Cara Menjalankan Proyek](how-to-run.html)).

## 8. Pindah dari database testing ke production

Tujuannya memulai production dengan database baru yang bersih: skema lengkap dan daftar mahasiswa, tanpa ujian percobaan. Database lama **tidak diubah**, jadi bisa kembali kapan saja. Urutan SQL dan migrasinya sudah dicoba di PostgreSQL lokal, tetapi **belum dijalankan di RDS**. Perkirakan backend berhenti sebentar di langkah 6.

1. **Snapshot RDS**: konsol AWS → RDS → instance → *Actions* → *Take snapshot*. Tunggu sampai *Available*.
2. **Siapkan koneksi** di EC2. Nilainya diketik tanpa tampil dan tidak masuk riwayat shell. Pakai role pemilik (bukan `sipinter_app`), tanpa `sslmode`:
   ```bash
   cd /opt/sipinter
   read -rs OLD_URL    # postgres://<owner>:<password>@<endpoint>:5432/<database-lama>
   read -rs NEW_URL    # sama, tetapi berakhiran /sipinter_production
   db() { docker run --rm -i postgres:17-alpine "$@"; }    # samakan versi mayor dengan RDS
   db psql "$OLD_URL?sslmode=require" -c "CREATE DATABASE sipinter_production"
   ```
3. **Buat tabel** di database baru:
   ```bash
   docker compose run --rm -T --no-deps -e MIGRATION_DATABASE_URL="$NEW_URL" backend node dist/db/migrate.js < /dev/null
   ```
4. **Salin daftar mahasiswa** dan mulai ID ujian dari 1000:
   ```bash
   db pg_dump "$OLD_URL?sslmode=require" --data-only --table=students | db psql "$NEW_URL?sslmode=require" -v ON_ERROR_STOP=1
   db psql "$NEW_URL?sslmode=require" -c "ALTER TABLE exams ALTER COLUMN exam_id RESTART WITH 1000"
   ```
   Langkah ID ini penting selama bucket S3-nya sama: file disimpan di `exams/exam-<id>/`, dan menghapus ujian menghapus seluruh folder itu. Tanpa langkah ini, ujian baru nomor 1 memakai folder ujian lama nomor 1.
5. **User aplikasi**: jalankan `backend/database/scripts/create-app-user.sql` pada `sipinter_production` (lihat README bagian AWS RDS) dengan **nama baru**, mis. `sipinter_prod_app`. Role berlaku untuk seluruh instance, jadi nama lama akan gagal dengan `role already exists`.
6. **Arahkan backend**: cadangkan dengan `cp -p .env.production .env.production.testing`, lalu ubah `DATABASE_URL` (user baru) **dan** `MIGRATION_DATABASE_URL` (pemilik) ke `sipinter_production`. Jika hanya satu yang diubah, deploy berikutnya memigrasi database yang salah. Kemudian:
   ```bash
   docker compose up -d --force-recreate --wait backend && docker compose exec -T nginx nginx -s reload
   ```
7. **Buat admin** (bagian 2 langkah 8), login, buat akun dosen, lalu isi ulang AI provider di **Pengaturan**. Pengaturan dan akun tidak ikut disalin.
8. **Periksa**: `/api/health/db` menjawab `up`, jumlah mahasiswa sama dengan database lama, dan satu lembar data demo bisa diunggah serta dinilai. Tutup shell agar `OLD_URL` dan `NEW_URL` hilang.

**Kembali ke database lama**: `cp -p .env.production.testing .env.production`, lalu ulangi perintah di langkah 6. Data yang dibuat di database baru tidak ikut. Hapus database lama hanya setelah production dipakai tanpa masalah dan tim setuju.

[Kembali ke beranda](../index.html)
