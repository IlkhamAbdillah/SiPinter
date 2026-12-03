import type { Queryable } from "../../config/database.js";
import type { AiProvider } from "./settings.types.js";

export type AiProviderRow = {
  provider: AiProvider;
  model: string | null;
  base_url: string | null;
  api_key_encrypted: string | null;
  is_active: boolean;
  updated_at: string;
};

export async function listProviderRows(
  db: Queryable,
): Promise<AiProviderRow[]> {
  const { rows } = await db.query<AiProviderRow>(
    "SELECT provider, model, base_url, api_key_encrypted, is_active, updated_at FROM ai_provider_settings",
  );
  return rows;
}

export async function findProviderRow(
  db: Queryable,
  provider: AiProvider,
): Promise<AiProviderRow | undefined> {
  const { rows } = await db.query<AiProviderRow>(
    `SELECT provider, model, base_url, api_key_encrypted, is_active, updated_at
       FROM ai_provider_settings WHERE provider = $1`,
    [provider],
  );
  return rows[0];
}

export async function findActiveProviderRow(
  db: Queryable,
): Promise<AiProviderRow | undefined> {
  const { rows } = await db.query<AiProviderRow>(
    `SELECT provider, model, base_url, api_key_encrypted, is_active, updated_at
       FROM ai_provider_settings WHERE is_active`,
  );
  return rows[0];
}

export async function saveProviderRow(
  db: Queryable,
  row: Pick<
    AiProviderRow,
    "provider" | "model" | "base_url" | "api_key_encrypted"
  >,
  userId: number,
): Promise<void> {
  await db.query(
    `INSERT INTO ai_provider_settings (provider, model, base_url, api_key_encrypted, updated_by)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (provider) DO UPDATE
        SET model = EXCLUDED.model,
            base_url = EXCLUDED.base_url,
            api_key_encrypted = EXCLUDED.api_key_encrypted,
            updated_by = EXCLUDED.updated_by,
            updated_at = now()`,
    [row.provider, row.model, row.base_url, row.api_key_encrypted, userId],
  );
}

/** Makes `provider` the only active one, or deactivates all when it is null. */
export async function setActiveProvider(
  db: Queryable,
  provider: AiProvider | null,
  userId: number,
): Promise<void> {
  await db.query(
    "UPDATE ai_provider_settings SET is_active = false WHERE is_active",
  );
  if (provider) {
    await db.query(
      "UPDATE ai_provider_settings SET is_active = true, updated_by = $2, updated_at = now() WHERE provider = $1",
      [provider, userId],
    );
  }
}
