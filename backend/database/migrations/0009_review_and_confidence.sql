-- =========================================================
-- Migration 0009: review aids for the lecturer
-- =========================================================
-- answers.ocr_confidence: how sure the model was that it read the
--   answer exactly (0–1). Low values and blank answers are shown as
--   "perlu ditinjau" (needs review).
-- answers.confirmed_at: the lecturer confirmed the OCR text as
--   correct ("Konfirmasi semua"); such answers no longer need review.
-- answers.lecturer_note: the lecturer's reason for a per-question
--   score (required by the API whenever a score is set).
-- answer_sheets.grading_skip_ocr: a queued sheet is graded from the
--   stored answer texts instead of reading the PDF again. Used after
--   the lecturer corrects an answer text, so only the changed answers
--   are graded by the AI again.
-- =========================================================

ALTER TABLE answers
    ADD COLUMN ocr_confidence DOUBLE PRECISION,
    ADD COLUMN confirmed_at TIMESTAMPTZ,
    ADD COLUMN lecturer_note TEXT,
    ADD CONSTRAINT check_answers_ocr_confidence
        CHECK (ocr_confidence >= 0 AND ocr_confidence <= 1);

ALTER TABLE answer_sheets
    ADD COLUMN grading_skip_ocr BOOLEAN NOT NULL DEFAULT false;
