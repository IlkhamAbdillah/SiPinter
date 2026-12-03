import { createApp } from "./app.js";
import { createPool } from "./config/database.js";
import { getEnv } from "./config/env.js";
import { S3Storage, UnconfiguredStorage } from "./lib/storage.js";
import { MB } from "./lib/upload.js";
import { failInterruptedJobs } from "./modules/grading/grading.repository.js";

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
});
if (!env.SETTINGS_ENCRYPTION_KEY) console.warn("[api] SETTINGS_ENCRYPTION_KEY is not set: AI provider API keys cannot be saved");

// Before listening, so a job queued by a new request is never mistaken for an old one.
await failInterruptedJobs(pool)
  .then((count) => count > 0 && console.warn(`[grading] ${count} interrupted job(s) marked as failed`))
  .catch((error: unknown) => {
    // The API still starts without a database (health checks report it).
    console.error("[grading] could not clean up interrupted jobs:", error instanceof Error ? error.message : error);
  });

const server = app.listen(env.PORT, () => {
  console.log(`[api] listening on http://localhost:${env.PORT} (${env.NODE_ENV})`);
});

let shuttingDown = false;
function shutdown(signal: string) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[api] ${signal} received, shutting down`);
  // Stop accepting connections, let in-flight requests finish, then close the pool.
  server.close(() => {
    pool.end().finally(() => process.exit(0));
  });
  setTimeout(() => process.exit(1), 10_000).unref();
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
