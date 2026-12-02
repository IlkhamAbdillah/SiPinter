export const AI_PROVIDERS = ["anthropic", "openai", "gemini", "self_hosted"] as const;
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
};

export const providerInfo: Record<
  AiProvider,
  { label: string; description: string; defaultBaseUrl: string | null; needsKey: boolean; suggestedModels: string[] }
> = {
  anthropic: {
    label: "Anthropic (Claude)",
    description: "Model Claude untuk penilaian isian dan uraian.",
    defaultBaseUrl: "https://api.anthropic.com/v1",
    needsKey: true,
    suggestedModels: ["claude-opus-5-5", "claude-sonnet-5-5", "claude-haiku-5-5", "claude-fable-5-2"],
  },
  openai: {
    label: "OpenAI",
    description: "Model GPT.",
    defaultBaseUrl: "https://api.openai.com/v1",
    needsKey: true,
    suggestedModels: [],
  },
  gemini: {
    label: "Google Gemini",
    description: "Model Gemini.",
    defaultBaseUrl: "https://generativelanguage.googleapis.com/v1beta",
    needsKey: true,
    suggestedModels: [],
  },
  self_hosted: {
    label: "Self-hosted / lokal",
    description: "Server OpenAI-compatible sendiri, mis. Ollama (http://host:11434/v1) atau vLLM. API key opsional.",
    defaultBaseUrl: null,
    needsKey: false,
    suggestedModels: [],
  },
};

/** Indonesian text for a check result. */
export function probeMessage(result: ProbeResult, notConfigured = "Belum dikonfigurasi"): string {
  switch (result.code) {
    case "OK":
      return result.models ? `Terhubung · ${result.models.length} model tersedia` : "Terhubung";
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
