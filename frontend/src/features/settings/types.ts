/** Display order on the settings page. */
export const AI_PROVIDERS = [
  "openrouter",
  "self_hosted",
  "anthropic",
  "openai",
  "gemini",
] as const;
export type AiProvider = (typeof AI_PROVIDERS)[number];

export type AiProviderSettings = {
  provider: AiProvider;
  model: string | null;
  base_url: string | null;
  has_api_key: boolean;
  is_active: boolean;
  updated_at: string | null;
};

export type AiSettings = {
  encryption_configured: boolean;
  active_provider: AiProvider | null;
  providers: AiProviderSettings[];
};

export type ProbeCode =
  | "OK"
  | "NOT_CONFIGURED"
  | "TIMEOUT"
  | "UNREACHABLE"
  | "AUTH_REJECTED"
  | "HTTP_ERROR"
  | "MODEL_NOT_FOUND"
  | "KEY_UNREADABLE"
  | "INCOMPLETE";

export type ProbeResult = {
  status: "up" | "down" | "not_configured";
  code: ProbeCode;
  latency_ms: number | null;
  http_status?: number;
  models?: string[];
  provider?: AiProvider;
  /** Connectivity check of the active provider: its configured model. */
  model?: string | null;
  /** Self-hosted: the base URL that answered (e.g. `/v1` added to the one entered). */
  resolved_base_url?: string;
};

export const providerInfo: Record<
  AiProvider,
  {
    label: string;
    defaultBaseUrl: string | null;
    needsKey: boolean;
    suggestedModels: string[];
  }
> = {
  anthropic: {
    label: "Claude",
    defaultBaseUrl: "https://api.anthropic.com/v1",
    needsKey: true,
    suggestedModels: [
      "claude-opus-5-5",
      "claude-sonnet-5-5",
      "claude-haiku-5-5",
      "claude-fable-5-2",
    ],
  },
  openai: {
    label: "OpenAI",
    defaultBaseUrl: "https://api.openai.com/v1",
    needsKey: true,
    suggestedModels: [],
  },
  gemini: {
    label: "Gemini",
    defaultBaseUrl: "https://generativelanguage.googleapis.com/v1beta",
    needsKey: true,
    suggestedModels: [],
  },
  openrouter: {
    label: "OpenRouter",
    defaultBaseUrl: "https://openrouter.ai/api/v1",
    needsKey: true,
    suggestedModels: ["nvidia/nemotron-3.5-super-vl:free"],
  },
  self_hosted: {
    label: "Lokal",
    defaultBaseUrl: null,
    needsKey: false,
    suggestedModels: [],
  },
};

/** Indonesian text for a check result. */
export function probeMessage(
  result: ProbeResult,
  notConfigured = "Belum dikonfigurasi",
): string {
  switch (result.code) {
    case "OK":
      return result.models
        ? `Terhubung · ${result.models.length} model tersedia`
        : "Terhubung";
    case "MODEL_NOT_FOUND":
      return "Terhubung, tetapi model yang dipilih tidak ada di daftar provider";
    case "NOT_CONFIGURED":
      return notConfigured;
    case "INCOMPLETE":
      return "Pengaturan provider belum lengkap (model / API key / base URL)";
    case "TIMEOUT":
      return "Tidak merespons (timeout)";
    case "UNREACHABLE":
      return "Tidak bisa dihubungi";
    case "AUTH_REJECTED":
      return `API key ditolak provider (HTTP ${result.http_status})`;
    case "HTTP_ERROR":
      return `Error HTTP ${result.http_status}`;
    case "KEY_UNREADABLE":
      return "API key tersimpan tidak bisa dibuka (SETTINGS_ENCRYPTION_KEY hilang atau berubah). Isi ulang API key.";
  }
}
