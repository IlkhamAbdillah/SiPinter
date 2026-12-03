import { createApp } from "./app.js";
import { createPool } from "./config/database.js";
import { getEnv } from "./config/env.js";
import { S3Storage, UnconfiguredStorage } from "./lib/storage.js";
import { MB } from "./lib/upload.js";
import { defaultModelFactory, GradingWorker } from "./modules/grading/grading.worker.js";

const env = getEnv();
const pool = createPool(env);
const storage = env.S3_BUCKET
  ? new S3Storage({
      bucket: env.S3_BUCKET,
      region: env.AWS_REGION,
      endpoint: env.S3_ENDPOINT,
      forcePathStyle: env.S3_FORCE_PATH_STYLE,
    })
  : new UnconfiguredStorage();
if (!env.S3_BUCKET) console.warn("[api] S3_BUCKET is not set: file uploads are disabled");

// Grades queued answer sheets in the background (OCR + grading by the active AI provider).
const worker = new GradingWorker({
  db: pool,
  storage,
  settings: { encryptionKey: env.SETTINGS_ENCRYPTION_KEY },
  concurrency: env.GRADING_CONCURRENCY,
  aiTimeoutMs: env.GRADING_AI_TIMEOUT_SECONDS * 1000,
  render: { dpi: env.GRADING_PDF_DPI, maxPages: env.GRADING_MAX_PAGES },
  maxPdfBytes: env.UPLOAD_MAX_PDF_MB * MB,
  denyDataCollection: env.GRADING_DENY_DATA_COLLECTION,
});

const app = createApp({
  db: pool,
  corsOrigins: env.CORS_ORIGINS,
  appOrigin: env.APP_ORIGIN,
  sessionTtlHours: env.SESSION_TTL_HOURS,
  secureCookies: env.SECURE_COOKIES,
  trustProxy: env.NODE_ENV === "production",
  storage,
  uploadLimits: { maxPdfBytes: env.UPLOAD_MAX_PDF_MB * MB, maxZipBytes: env.UPLOAD_MAX_ZIP_MB * MB },
  settings: { encryptionKey: env.SETTINGS_ENCRYPTION_KEY },
  notifyGrading: () => worker.notify(),
  createModel: defaultModelFactory({
    timeoutMs: env.GRADING_AI_TIMEOUT_SECONDS * 1000,
    denyDataCollection: env.GRADING_DENY_DATA_COLLECTION,
  }),
  aiTimeoutMs: env.GRADING_AI_TIMEOUT_SECONDS * 1000,
});
if (!env.SETTINGS_ENCRYPTION_KEY) console.warn("[api] SETTINGS_ENCRYPTION_KEY is not set: AI provider API keys cannot be saved");

const server = app.listen(env.PORT, () => {
  console.log(`[api] listening on http://localhost:${env.PORT} (${env.NODE_ENV})`);
});
if (env.GRADING_ENABLED) {
  worker.start();
} else {
  console.warn("[api] GRADING_ENABLED=false: queued answer sheets are not graded by this process");
}

let shuttingDown = false;
function shutdown(signal: string) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[api] ${signal} received, shutting down`);
  // Stop accepting connections and taking sheets, let in-flight requests finish, then close the pool.
  // A sheet still being graded at the deadline stays `processing` and is queued again on start.
  void worker.stop();
  server.close(() => {
    pool.end().finally(() => process.exit(0));
  });
  setTimeout(() => process.exit(1), 10_000).unref();
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
