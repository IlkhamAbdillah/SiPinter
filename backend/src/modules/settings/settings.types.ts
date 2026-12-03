/** Matches the CHECK constraint in migrations 0007/0008. */
export const AI_PROVIDERS = [
  "anthropic",
  "openai",
  "gemini",
  "self_hosted",
  "openrouter",
] as const;
export type AiProvider = (typeof AI_PROVIDERS)[number];

/** One provider's settings as the browser sees them: the API key itself never leaves the server. */
export type AiProviderSettings = {
  provider: AiProvider;
  model: string | null;
  base_url: string | null;
  has_api_key: boolean;
  is_active: boolean;
  updated_at: string | null;
};

export type AiSettings = {
  /** False while SETTINGS_ENCRYPTION_KEY is unset: API keys cannot be saved. */
  encryption_configured: boolean;
  active_provider: AiProvider | null;
  providers: AiProviderSettings[];
};

export const CONNECTIVITY_TARGETS = [
  "database",
  "storage",
  "ai_provider",
] as const;
export type ConnectivityTarget = (typeof CONNECTIVITY_TARGETS)[number];

/**
 * Result of one connectivity check. Always answered with 200; `status` says how it went and
 * `code` why (the frontend turns codes into Indonesian text). Never contains secrets.
 */
export type ProbeResult = {
  status: "up" | "down" | "not_configured";
  code:
    | "OK"
    | "NOT_CONFIGURED"
    | "TIMEOUT"
    | "UNREACHABLE"
    | "AUTH_REJECTED"
    | "HTTP_ERROR"
    | "MODEL_NOT_FOUND"
    | "KEY_UNREADABLE"
    | "INCOMPLETE";
  latency_ms: number | null;
  /** Upstream HTTP status for HTTP_ERROR / AUTH_REJECTED. */
  http_status?: number;
  /** AI provider checks: model ids the key can use (first 200). */
  models?: string[];
  /** AI provider checks: which provider was tested. */
  provider?: AiProvider;
  /** Connectivity check of the active provider: its configured model. */
  model?: string | null;
  /** Self-hosted: the base URL that answered, when it differs from the one given (e.g. `/v1` added). */
  resolved_base_url?: string;
};
