-- =========================================================
-- Migration 0007: AI provider settings
-- =========================================================
-- One row per AI provider an admin has configured from the
-- settings page. The AI service reads the active provider.
--
-- api_key_encrypted: AES-256-GCM ciphertext made by the API
-- with SETTINGS_ENCRYPTION_KEY (never stored or sent in plain
-- text; the browser only learns whether a key is set).
-- base_url: self-hosted endpoint (OpenAI-compatible), or an
-- optional proxy/gateway URL for the cloud providers.
-- At most one provider is active.
-- =========================================================

CREATE TABLE ai_provider_settings (
    provider VARCHAR(30) PRIMARY KEY,
    model VARCHAR(200),
    base_url TEXT,
    api_key_encrypted TEXT,
    is_active BOOLEAN NOT NULL DEFAULT false,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_by INTEGER,

    CONSTRAINT check_ai_provider
        CHECK (provider IN ('anthropic', 'openai', 'gemini', 'self_hosted')),

    CONSTRAINT fk_ai_provider_settings_user
        FOREIGN KEY (updated_by)
        REFERENCES users(lecturer_id)
        ON UPDATE CASCADE
        ON DELETE SET NULL
);

CREATE UNIQUE INDEX unique_active_ai_provider
    ON ai_provider_settings (is_active)
    WHERE is_active;
