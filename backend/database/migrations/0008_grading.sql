-- =========================================================
-- Migration 0008: automatic grading (OCR + grading by the AI provider)
-- =========================================================
-- grading_status: where a sheet is in the background grading
-- queue. The lecturer starts grading with a button; the API
-- sets `queued`, a worker inside the backend process takes one
-- sheet at a time (`processing`) and ends in `graded` or
-- `failed` (grading_error holds a code such as AI_TIMEOUT,
-- never the provider's error text).
--
-- answers.grading_note: the model's short reason for an
-- answer's score (Indonesian), shown to the lecturer.
--
-- grading_runs: one row per processed sheet, for cost and
-- troubleshooting (tokens, cost in US$, duration, error code).
--
-- ai_provider_settings: adds the `openrouter` provider.
-- =========================================================

ALTER TABLE answer_sheets
    ADD COLUMN grading_status VARCHAR(20) NOT NULL DEFAULT 'not_graded',
    ADD COLUMN grading_error VARCHAR(50),
    ADD COLUMN grading_attempts INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN grading_requested_at TIMESTAMPTZ,
    ADD COLUMN grading_started_at TIMESTAMPTZ,
    ADD COLUMN graded_at TIMESTAMPTZ,
    ADD CONSTRAINT check_answer_sheets_grading_status
        CHECK (grading_status IN ('not_graded', 'queued', 'processing', 'graded', 'failed'));

-- Sheets that already have a final score were graded before this migration.
UPDATE answer_sheets s
   SET grading_status = 'graded', graded_at = now()
 WHERE EXISTS (SELECT 1 FROM scores sc WHERE sc.answer_sheet_id = s.answer_sheet_id);

CREATE INDEX idx_answer_sheets_grading_queue
    ON answer_sheets (grading_requested_at)
    WHERE grading_status = 'queued';

ALTER TABLE answers
    ADD COLUMN grading_note TEXT;

CREATE TABLE grading_runs (
    grading_run_id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    answer_sheet_id INTEGER NOT NULL,
    provider VARCHAR(30),
    model VARCHAR(200),
    status VARCHAR(20) NOT NULL,
    error_code VARCHAR(50),
    page_count INTEGER,
    model_calls INTEGER NOT NULL DEFAULT 0,
    prompt_tokens INTEGER NOT NULL DEFAULT 0,
    completion_tokens INTEGER NOT NULL DEFAULT 0,
    cost_usd NUMERIC(12, 6),
    duration_ms INTEGER NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT fk_grading_runs_answer_sheet
        FOREIGN KEY (answer_sheet_id)
        REFERENCES answer_sheets(answer_sheet_id)
        ON UPDATE CASCADE
        ON DELETE CASCADE,

    CONSTRAINT check_grading_runs_status
        CHECK (status IN ('graded', 'failed', 'discarded'))
);

CREATE INDEX idx_grading_runs_answer_sheet
    ON grading_runs (answer_sheet_id);

ALTER TABLE ai_provider_settings
    DROP CONSTRAINT check_ai_provider,
    ADD CONSTRAINT check_ai_provider
        CHECK (provider IN ('anthropic', 'openai', 'gemini', 'self_hosted', 'openrouter'));
