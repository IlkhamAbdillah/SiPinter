import {
  type Database,
  type Queryable,
  withTransaction,
} from "../../config/database.js";
import { HttpError } from "../../lib/http-error.js";
import { decryptSecret, encryptSecret } from "../../lib/secret-box.js";
import {
  DEFAULT_BASE_URLS,
  type FetchLike,
  GRADING_PROVIDERS,
  probeProvider,
  REQUIRES_API_KEY,
} from "./ai-providers.js";
import {
  type AiProviderRow,
  findActiveProviderRow,
  findProviderRow,
  listProviderRows,
  saveProviderRow,
  setActiveProvider,
} from "./settings.repository.js";
import type {
  TestProviderInput,
  UpdateProviderInput,
} from "./settings.schema.js";
import {
  AI_PROVIDERS,
  type AiProvider,
  type AiSettings,
  type ProbeResult,
} from "./settings.types.js";

export type SettingsDeps = {
  /** SETTINGS_ENCRYPTION_KEY (32 bytes); without it API keys cannot be saved or read. */
  encryptionKey?: Buffer;
  /** Outbound HTTP; replaced in tests. */
  fetch: FetchLike;
};

/** The ciphertext is bound to its provider, so it cannot be moved to another row. */
const keyContext = (provider: AiProvider) => `ai_provider_settings:${provider}`;

export async function getAiSettings(
  db: Queryable,
  deps: SettingsDeps,
): Promise<AiSettings> {
  const rows = new Map(
    (await listProviderRows(db)).map((row) => [row.provider, row]),
  );
  const providers = AI_PROVIDERS.map((provider) => {
    const row = rows.get(provider);
    return {
      provider,
      model: row?.model ?? null,
      base_url: row?.base_url ?? null,
      has_api_key: Boolean(row?.api_key_encrypted),
      is_active: row?.is_active ?? false,
      updated_at: row?.updated_at ?? null,
    };
  });
  return {
    encryption_configured: Boolean(deps.encryptionKey),
    active_provider:
      providers.find((provider) => provider.is_active)?.provider ?? null,
    providers,
  };
}

export async function updateProvider(
  db: Database,
  deps: SettingsDeps,
  provider: AiProvider,
  input: UpdateProviderInput,
  userId: number,
): Promise<AiSettings> {
  if (typeof input.api_key === "string" && !deps.encryptionKey) {
    throw new HttpError(
      503,
      "SETTINGS_ENCRYPTION_NOT_CONFIGURED",
      "SETTINGS_ENCRYPTION_KEY is not set on this server, so API keys cannot be stored",
    );
  }
  await withTransaction(db, async (client) => {
    const current = await findProviderRow(client, provider);
    const next = {
      provider,
      model: input.model === undefined ? (current?.model ?? null) : input.model,
      base_url:
        input.base_url === undefined
          ? (current?.base_url ?? null)
          : input.base_url,
      api_key_encrypted:
        input.api_key === undefined
          ? (current?.api_key_encrypted ?? null)
          : input.api_key === null
            ? null
            : encryptSecret(
                deps.encryptionKey!,
                input.api_key,
                keyContext(provider),
              ),
    };
    if (current?.is_active && missingFields(next).length > 0) {
      throw incomplete(provider, missingFields(next));
    }
    await saveProviderRow(client, next, userId);
  });
  return getAiSettings(db, deps);
}

export async function activateProvider(
  db: Database,
  deps: SettingsDeps,
  provider: AiProvider | null,
  userId: number,
): Promise<AiSettings> {
  await withTransaction(db, async (client) => {
    if (provider) {
      const row = await findProviderRow(client, provider);
      const missing = row
        ? missingFields(row)
        : ["model", ...(REQUIRES_API_KEY[provider] ? ["api_key"] : [])];
      if (missing.length > 0) throw incomplete(provider, missing);
    }
    await setActiveProvider(client, provider, userId);
  });
  return getAiSettings(db, deps);
}

/**
 * Calls the provider (lists its models). `overrides` replace stored values for this call only, so
 * a base URL or key can be tried, and the model list fetched, before saving. A model is optional.
 */
export type ActiveProviderConfig = {
  provider: AiProvider;
  model: string;
  baseUrl: string;
  apiKey: string | null;
};

/**
 * The active provider with its decrypted API key, for the grading pipeline. Throws a 409 with a
 * code the frontend explains when grading cannot run with the current settings.
 */
export async function loadActiveProvider(
  db: Queryable,
  deps: Pick<SettingsDeps, "encryptionKey">,
): Promise<ActiveProviderConfig> {
  const row = await findActiveProviderRow(db);
  if (!row) {
    throw new HttpError(409, "AI_PROVIDER_NOT_CONFIGURED", "No AI provider is active; an admin sets one under Settings");
  }
  if (!GRADING_PROVIDERS.includes(row.provider)) {
    throw new HttpError(
      409,
      "AI_PROVIDER_UNSUPPORTED",
      `Grading supports ${GRADING_PROVIDERS.join(", ")}; the active provider is ${row.provider}`,
    );
  }
  const baseUrl = row.base_url ?? DEFAULT_BASE_URLS[row.provider];
  if (!row.model || !baseUrl || (REQUIRES_API_KEY[row.provider] && !row.api_key_encrypted)) {
    throw incomplete(row.provider, missingFields(row));
  }
  let apiKey: string | null = null;
  if (row.api_key_encrypted) {
    try {
      if (!deps.encryptionKey) throw new Error("no key");
      apiKey = decryptSecret(deps.encryptionKey, row.api_key_encrypted, keyContext(row.provider));
    } catch {
      throw new HttpError(
        409,
        "AI_PROVIDER_KEY_UNREADABLE",
        "The stored API key cannot be decrypted; an admin has to enter it again",
      );
    }
  }
  return { provider: row.provider, model: row.model, baseUrl, apiKey };
}

export async function testProvider(
  db: Queryable,
  deps: SettingsDeps,
  provider: AiProvider,
  overrides: TestProviderInput = {},
): Promise<ProbeResult> {
  const row = await findProviderRow(db, provider);
  return probeStoredProvider(deps, provider, row, overrides);
}

export async function probeStoredProvider(
  deps: SettingsDeps,
  provider: AiProvider,
  row: AiProviderRow | undefined,
  overrides: TestProviderInput = {},
): Promise<ProbeResult> {
  const model =
    overrides.model !== undefined ? overrides.model : (row?.model ?? null);
  const baseUrl =
    (overrides.base_url !== undefined ? overrides.base_url : row?.base_url) ??
    DEFAULT_BASE_URLS[provider];

  let apiKey: string | null = overrides.api_key ?? null;
  if (!apiKey && row?.api_key_encrypted) {
    try {
      if (!deps.encryptionKey) throw new Error("no key");
      apiKey = decryptSecret(
        deps.encryptionKey,
        row.api_key_encrypted,
        keyContext(provider),
      );
    } catch {
      // Encryption key missing or changed since the API key was saved.
      return {
        status: "down",
        code: "KEY_UNREADABLE",
        latency_ms: null,
        provider,
      };
    }
  }
  if (!baseUrl || (REQUIRES_API_KEY[provider] && !apiKey)) {
    return {
      status: "not_configured",
      code: "INCOMPLETE",
      latency_ms: null,
      provider,
    };
  }
  return probeProvider(deps.fetch, provider, { baseUrl, apiKey, model });
}

function missingFields(
  row: Pick<
    AiProviderRow,
    "provider" | "model" | "base_url" | "api_key_encrypted"
  >,
): string[] {
  const missing: string[] = [];
  if (!row.model) missing.push("model");
  if (REQUIRES_API_KEY[row.provider] && !row.api_key_encrypted)
    missing.push("api_key");
  if (!DEFAULT_BASE_URLS[row.provider] && !row.base_url)
    missing.push("base_url");
  return missing;
}

const incomplete = (provider: AiProvider, missing: string[]) =>
  new HttpError(
    409,
    "AI_PROVIDER_INCOMPLETE",
    `The ${provider} provider is missing: ${missing.join(", ")}`,
    {
      missing,
    },
  );
