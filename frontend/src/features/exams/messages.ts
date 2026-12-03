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
  ANSWER_SHEET_FILE_NOT_FOUND: "PDF lembar jawaban belum diunggah.",
  ANSWER_KEY_MISSING: "Semua soal harus punya kunci jawaban sebelum dinilai otomatis.",
  GRADING_IN_PROGRESS: "Lembar jawaban ini sedang dinilai.",
  AI_PROVIDER_NOT_READY: "Belum ada AI provider aktif yang siap dipakai. Minta admin memeriksa halaman Pengaturan.",
  AI_PROVIDER_UNSUPPORTED: "Penilaian otomatis baru mendukung provider self-hosted dan OpenAI.",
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
};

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

/** Why a background grading attempt failed (`grading_error`). */
const gradingErrors: Record<string, string> = {
  AI_UNREACHABLE: "Server AI tidak bisa dihubungi. Pastikan server menyala dan terhubung.",
  AI_TIMEOUT: "Server AI terlalu lama menjawab.",
  AI_AUTH_REJECTED: "API key ditolak oleh server AI.",
  AI_RATE_LIMITED: "Batas pemakaian server AI tercapai. Coba lagi nanti.",
  AI_HTTP_ERROR: "Server AI menjawab dengan kesalahan. Periksa nama model di Pengaturan.",
  AI_BAD_OUTPUT: "Jawaban model AI tidak bisa dibaca.",
  NO_ANSWERS_FOUND: "Tidak ada jawaban yang terbaca di PDF ini. Periksa file-nya, lalu coba lagi atau isi jawabannya secara manual.",
  PDF_UNREADABLE: "PDF lembar jawaban tidak bisa dibaca.",
  PDF_TOO_MANY_PAGES: "PDF lembar jawaban terlalu panjang (maksimal 20 halaman).",
  INTERRUPTED: "Penilaian terhenti karena server dimulai ulang.",
};

export function gradingErrorMessage(code: string | null): string {
  return (
    (code && (gradingErrors[code] ?? messages[code])) ||
    "Penilaian otomatis gagal. Silakan coba lagi."
  );
}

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
