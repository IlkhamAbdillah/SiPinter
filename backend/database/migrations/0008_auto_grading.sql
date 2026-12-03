-- =========================================================
-- Migration 0008: automatic grading
-- =========================================================
-- answers.reasoning: the model's explanation for `score`,
-- shown to the lecturer. Cleared together with the score.
--
-- answer_sheets.grading_status: progress of the background
-- grading job.
--   idle    nothing running (the sheet may or may not be graded)
--   queued  waiting for its turn
--   running being read and graded
--   failed  the last attempt failed; grading_error has the code
-- =========================================================

ALTER TABLE answers
    ADD COLUMN reasoning TEXT;

ALTER TABLE answer_sheets
    ADD COLUMN grading_status VARCHAR(20) NOT NULL DEFAULT 'idle',
    ADD COLUMN grading_error VARCHAR(50),
    ADD CONSTRAINT check_answer_sheets_grading_status
        CHECK (grading_status IN ('idle', 'queued', 'running', 'failed'));
