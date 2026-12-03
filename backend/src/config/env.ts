import { z } from "zod";

const databaseUrl = z
  .url({ protocol: /^postgres(ql)?$/ })
  // pg lets `sslmode` in the URL override the `ssl` object built from DATABASE_SSL,
  // which would silently weaken certificate checks. Keep TLS settings in one place.
  .refine((value) => !new URL(value).searchParams.has("sslmode"), {
    message: "Remove sslmode from DATABASE_URL; use DATABASE_SSL instead",
  });

const envSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    DATABASE_URL: databaseUrl,
    // disable: plain TCP (local Docker only)
    // require: TLS without certificate verification
    // verify-full: TLS + verify the server certificate against DATABASE_SSL_CA_PATH (use for AWS RDS)
    DATABASE_SSL: z.enum(["disable", "require", "verify-full"]).default("disable"),
    DATABASE_SSL_CA_PATH: z.string().min(1).optional(),
    DATABASE_POOL_MAX: z.coerce.number().int().min(1).max(100).default(10),
    // Public origin of the web app (what the browser shows in the address bar).
    // State-changing requests from any other origin are rejected (CSRF defence).
    APP_ORIGIN: z.url().optional(),
    // Absolute session lifetime; users must log in again afterwards.
    SESSION_TTL_HOURS: z.coerce.number().int().min(1).max(720).default(12),
    // Session cookies are HTTPS-only (`Secure`, `__Host-` prefix) by default in production.
    // `false` is ONLY for a temporary plain-HTTP deployment (e.g. http://<ec2-ip> before a
    // domain and TLS certificate exist); browsers drop Secure cookies over HTTP, so login would fail.
    SECURE_COOKIES: z.enum(["true", "false"]).optional(),
    // Comma-separated browser origins allowed to call the API directly.
    // Leave empty when the browser reaches the API through the same origin (Next.js rewrite or Nginx).
    CORS_ORIGINS: z
      .string()
      .default("")
      .transform((value) =>
        value
          .split(",")
          .map((origin) => origin.trim())
          .filter(Boolean),
      )
      .pipe(z.array(z.url())),
    // ---------- File storage (S3) ----------
    // Required in production. Unset in development disables uploads (503 STORAGE_NOT_CONFIGURED).
    // Credentials come from the AWS SDK default chain: the EC2 instance role in production,
    // AWS_ACCESS_KEY_ID/AWS_SECRET_ACCESS_KEY for the local S3 mock.
    S3_BUCKET: z.string().trim().min(3).max(63).optional(),
    AWS_REGION: z.string().trim().min(1).default("ap-southeast-1"),
    // Local S3-compatible server only (docker-compose.dev.yml). Rejected in production.
    S3_ENDPOINT: z.url().optional(),
    S3_FORCE_PATH_STYLE: z.enum(["true", "false"]).default("false"),
    UPLOAD_MAX_PDF_MB: z.coerce.number().int().min(1).max(100).default(20),
    UPLOAD_MAX_ZIP_MB: z.coerce.number().int().min(1).max(500).default(100),
    // ---------- Settings (admin "Pengaturan" page) ----------
    // 32 random bytes, base64 (`openssl rand -base64 32`). Encrypts AI provider API keys stored in
    // the database. Unset: saving an API key answers 503 SETTINGS_ENCRYPTION_NOT_CONFIGURED.
    // Changing it makes stored keys unreadable; they then have to be entered again.
    SETTINGS_ENCRYPTION_KEY: z
      .string()
      .trim()
      .refine((value) => Buffer.from(value, "base64").length === 32, "Must be 32 bytes, base64-encoded")
      .optional(),
    // ---------- Grading (OCR + grading by the active AI provider, in the background) ----------
    // `false` stops the worker in this process; queued sheets wait until it runs again.
    GRADING_ENABLED: z.enum(["true", "false"]).default("true"),
    // Sheets graded at the same time. Free models have tight rate limits, so 1 by default.
    GRADING_CONCURRENCY: z.coerce.number().int().min(1).max(8).default(1),
    // Per model call (one page or one batch of answers), retries not included.
    GRADING_AI_TIMEOUT_SECONDS: z.coerce.number().int().min(10).max(900).default(180),
    GRADING_PDF_DPI: z.coerce.number().int().min(72).max(300).default(150),
    // Sheets with more pages fail with PDF_TOO_MANY_PAGES instead of being sent to the model.
    GRADING_MAX_PAGES: z.coerce.number().int().min(1).max(100).default(20),
    // OpenRouter only: route to providers that neither store nor train on prompts. Most `:free`
    // models have no such provider, so grading fails with AI_DATA_POLICY_BLOCKED when this is on.
    GRADING_DENY_DATA_COLLECTION: z.enum(["true", "false"]).default("false"),
  })
  .superRefine((env, ctx) => {
    if (env.DATABASE_SSL === "verify-full" && !env.DATABASE_SSL_CA_PATH) {
      ctx.addIssue({
        code: "custom",
        path: ["DATABASE_SSL_CA_PATH"],
        message: "Required when DATABASE_SSL=verify-full",
      });
    }
    if (env.NODE_ENV === "production" && !env.APP_ORIGIN) {
      ctx.addIssue({ code: "custom", path: ["APP_ORIGIN"], message: "Required in production" });
    }
    if (env.NODE_ENV === "production" && !env.S3_BUCKET) {
      ctx.addIssue({ code: "custom", path: ["S3_BUCKET"], message: "Required in production" });
    }
    if (env.NODE_ENV === "production" && env.S3_ENDPOINT) {
      ctx.addIssue({
        code: "custom",
        path: ["S3_ENDPOINT"],
        message: "Only for a local S3 mock; remove it in production",
      });
    }
    if (env.NODE_ENV === "production" && env.DATABASE_SSL === "disable") {
      ctx.addIssue({
        code: "custom",
        path: ["DATABASE_SSL"],
        message: "TLS must be enabled in production",
      });
    }
  })
  .transform((env) => ({
    ...env,
    APP_ORIGIN: env.APP_ORIGIN ?? "http://localhost:3000",
    SECURE_COOKIES: env.SECURE_COOKIES === undefined ? env.NODE_ENV === "production" : env.SECURE_COOKIES === "true",
    S3_FORCE_PATH_STYLE: env.S3_FORCE_PATH_STYLE === "true",
    GRADING_ENABLED: env.GRADING_ENABLED === "true",
    GRADING_DENY_DATA_COLLECTION: env.GRADING_DENY_DATA_COLLECTION === "true",
    SETTINGS_ENCRYPTION_KEY: env.SETTINGS_ENCRYPTION_KEY ? Buffer.from(env.SETTINGS_ENCRYPTION_KEY, "base64") : undefined,
  }));

export type Env = z.infer<typeof envSchema>;

export function parseEnv(source: NodeJS.ProcessEnv): Env {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    // Only report variable names and rule messages, never the values themselves.
    const issues = result.error.issues
      .map((issue) => `  - ${issue.path.join(".") || "(root)"}: ${issue.message}`)
      .join("\n");
    throw new Error(`Invalid environment configuration:\n${issues}`);
  }
  return result.data;
}

let cachedEnv: Env | undefined;

export function getEnv(): Env {
  cachedEnv ??= parseEnv(process.env);
  return cachedEnv;
}
