import { ApiError } from "@/lib/api-client";

/** Indonesian text for the API's error codes (the API itself answers in English). */
const messages: Record<string, string> = {
  NETWORK_ERROR: "Tidak dapat terhubung ke server. Periksa koneksi Anda.",
  ABORTED: "Upload dibatalkan.",
  VALIDATION_ERROR: "Periksa kembali isian formulir.",
  EXAM_NOT_FOUND: "Ujian tidak ditemukan.",
  EXAM_CODE_TAKEN: "Kode ujian sudah dipakai ujian lain. Pilih kode lain.",
  EXAM_CODE_MISSING: "Isi kode ujian terlebih dahulu lewat Edit ujian.",
  QUESTION_TYPE_IN_USE: "Masih ada soal dengan tipe yang ingin Anda hapus. Unggah ulang kunci jawaban tanpa tipe itu dulu.",
  FILE_TOO_LARGE: "Ukuran file melebihi batas.",
  UNSUPPORTED_MEDIA_TYPE: "File tidak terkirim dengan benar. Coba lagi.",
  UNSUPPORTED_FILE_TYPE: "Jenis file tidak didukung.",
  INVALID_FILENAME: "Nama file tidak sesuai format.",
  EXAM_CODE_MISMATCH: "Kode ujian di nama file tidak sama dengan kode ujian ini.",
  UNKNOWN_STUDENT: "NIM tidak terdaftar.",
  ANSWER_SHEET_HAS_FILE: "Mahasiswa ini sudah punya lembar jawaban. Centang \"Ganti file yang sudah ada\" untuk menggantinya.",
  ANSWER_SHEET_VERIFIED: "Lembar jawaban sudah diverifikasi. Batalkan verifikasi dulu untuk mengubahnya.",
  ANSWER_SHEET_NOT_FOUND: "Lembar jawaban tidak ditemukan.",
  ANSWER_SHEET_NOT_GRADED: "Lembar jawaban belum dinilai sehingga belum bisa diverifikasi.",
  QUESTION_NOT_FOUND: "Soal tidak ditemukan di ujian ini.",
  SCORE_ABOVE_POINTS: "Nilai tidak boleh melebihi bobot soal.",
  FORBIDDEN: "Hanya admin yang boleh mengubah pengaturan ini.",
  SETTINGS_ENCRYPTION_NOT_CONFIGURED:
    "SETTINGS_ENCRYPTION_KEY belum diisi di server, jadi API key tidak bisa disimpan.",
  AI_PROVIDER_INCOMPLETE: "Lengkapi dulu pengaturan provider ini (model, API key, atau base URL).",
  DUPLICATE_STUDENT: "Ada lebih dari satu file untuk NIM yang sama di dalam ZIP.",
  NOT_A_PDF: "Bukan file PDF.",
  INVALID_ENTRY: "File di dalam ZIP rusak atau tidak didukung.",
  ENCRYPTED_ENTRY: "File di dalam ZIP diberi kata sandi.",
  INVALID_ZIP: "File ZIP rusak atau berisi nama file yang tidak aman.",
  ZIP_TOO_MANY_FILES: "ZIP berisi terlalu banyak file (maksimal 200 PDF).",
  ZIP_TOO_LARGE: "Isi ZIP terlalu besar setelah diekstrak.",
  UPLOAD_CONFLICT: "Ada upload lain untuk mahasiswa yang sama. Coba lagi.",
  STORAGE_UNAVAILABLE: "Penyimpanan file sedang bermasalah. Coba lagi beberapa saat lagi.",
  STORAGE_NOT_CONFIGURED: "Penyimpanan file belum dikonfigurasi di server.",
  QUESTION_PAPER_NOT_FOUND: "Soal belum diunggah.",
  EXAM_ALREADY_GRADED: "Kunci jawaban tidak bisa diganti karena sudah ada lembar jawaban yang dinilai.",
  INVALID_ANSWER_KEY: "Ada baris kunci jawaban yang belum benar. Perbaiki lalu unggah ulang.",
  INVALID_CSV_HEADER: "Header CSV tidak sesuai template. Unduh template lalu salin isian Anda ke sana.",
  INVALID_CSV: "File tidak bisa dibaca sebagai CSV. Simpan dari Excel dengan format \"CSV UTF-8\".",
  EMPTY_ANSWER_KEY: "CSV belum berisi soal.",
  TOO_MANY_QUESTIONS: "Satu ujian maksimal berisi 1000 soal.",
  AI_PROVIDER_NOT_CONFIGURED: "Belum ada provider AI yang aktif. Admin perlu mengaturnya di menu Pengaturan.",
  AI_PROVIDER_UNSUPPORTED: "Provider AI yang aktif belum didukung untuk penilaian. Pakai OpenRouter, OpenAI, atau Lokal.",
  AI_PROVIDER_KEY_UNREADABLE: "API key provider AI tidak bisa dibuka. Admin perlu mengisi ulang API key di Pengaturan.",
  EXAM_HAS_NO_ANSWER_KEY: "Unggah kunci jawaban untuk semua soal sebelum menilai.",
  NOTHING_TO_GRADE: "Tidak ada lembar jawaban yang menunggu penilaian.",
  INVALID_PDF: "File PDF rusak dan tidak bisa dibuka. Pindai atau ekspor ulang PDF-nya.",
  SHEETS_NOT_VERIFIABLE: "Sebagian lembar belum bisa diverifikasi, jadi tidak ada yang diubah.",
  GRADING_IN_PROGRESS: "Lembar sedang dinilai AI.",
  STUDENT_EXISTS: "NIM ini sudah terdaftar.",
  EMAIL_TAKEN: "Email sudah dipakai akun lain.",
  QUESTION_PAPER_MISSING: "Unggah PDF soal terlebih dahulu.",
  EXTRACTION_FAILED: "AI gagal membaca PDF soal. Coba lagi atau isi lewat CSV.",
};

/** Why grading one sheet failed (`grading_error`), in Indonesian. */
const gradingErrors: Record<string, string> = {
  AI_UNREACHABLE: "Provider AI tidak bisa dihubungi.",
  AI_TIMEOUT: "Provider AI terlalu lama merespons.",
  AI_AUTH_REJECTED: "API key ditolak provider AI.",
  AI_INSUFFICIENT_CREDITS: "Kredit provider AI habis.",
  AI_RATE_LIMITED: "Terlalu banyak permintaan ke provider AI (batas model gratis). Coba lagi nanti.",
  AI_MODEL_NOT_FOUND: "Model AI tidak ditemukan di provider.",
  AI_DATA_POLICY_BLOCKED: "Model ini tidak tersedia dengan pengaturan privasi data saat ini.",
  AI_HTTP_ERROR: "Provider AI sedang bermasalah.",
  AI_EMPTY_RESPONSE: "Provider AI tidak memberi jawaban.",
  AI_CANCELLED: "Penilaian dihentikan.",
  AI_INVALID_OUTPUT: "Jawaban AI tidak sesuai format. Coba nilai ulang.",
  PDF_INVALID: "File PDF tidak bisa dibaca.",
  PDF_TOO_MANY_PAGES: "PDF terlalu banyak halaman.",
  PDF_RENDER_FAILED: "Halaman PDF gagal diubah menjadi gambar.",
  NO_ANSWERS_FOUND: "Tidak ada satu pun jawaban yang terbaca. Periksa apakah file-nya benar, lalu nilai ulang.",
  OBJECT_TOO_LARGE: "File PDF terlalu besar untuk diproses.",
  STORAGE_UNAVAILABLE: "File tidak bisa diambil dari penyimpanan.",
  STORAGE_NOT_CONFIGURED: "Penyimpanan file belum dikonfigurasi di server.",
  GRADING_INTERRUPTED: "Penilaian terputus beberapa kali (server dimulai ulang).",
  AI_PROVIDER_INCOMPLETE: "Pengaturan provider AI belum lengkap.",
};

/** Indonesian text for an API error code that arrived as data (e.g. `blocked_by`). */
export function codeMessage(code: string): string {
  return messages[code] ?? gradingErrors[code] ?? "Terjadi kesalahan pada server.";
}

export function gradingErrorMessage(code: string | null): string {
  if (!code) return "Penilaian gagal.";
  return gradingErrors[code] ?? messages[code] ?? "Terjadi kesalahan saat menilai.";
}

/** Problems in one row of the answer-key CSV. */
export const rowErrorMessages: Record<string, string> = {
  INVALID_NUMBER: "Nomor harus bilangan bulat mulai dari 1",
  DUPLICATE_NUMBER: "Nomor soal sudah dipakai di baris lain",
  INVALID_TYPE: "Tipe harus pilgan, isian, atau uraian",
  TYPE_NOT_ENABLED: "Tipe soal ini tidak dicentang untuk ujian ini",
  MISSING_QUESTION: "Pertanyaan wajib diisi",
  MISSING_ANSWER: "Kunci jawaban wajib diisi",
  INVALID_CHOICE: "Kunci pilihan ganda harus satu huruf A–E",
  INVALID_POINTS: "Bobot harus angka lebih dari 0 dan paling besar 1000 (maks. 2 desimal)",
  TOO_LONG: "Isi terlalu panjang",
};

export function errorMessage(error: unknown): string {
  if (!(error instanceof ApiError)) return "Terjadi kesalahan. Silakan coba lagi.";
  const known = messages[error.code];
  if (error.code === "FILE_TOO_LARGE") {
    const max = (error.details as { max_bytes?: number } | undefined)?.max_bytes;
    return max ? `Ukuran file melebihi batas ${Math.round(max / 1024 / 1024)} MB.` : known!;
  }
  return known ?? "Terjadi kesalahan pada server. Silakan coba lagi.";
}

/** Reason a ZIP entry was skipped, in Indonesian (falls back to the API's text). */
export function skipReason(code: string, fallback: string): string {
  return messages[code] ?? fallback;
}
