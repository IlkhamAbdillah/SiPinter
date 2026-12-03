-- =========================================================
-- Migration 0005: per-answer scores and lecturer corrections
-- =========================================================
-- score: what the grading pipeline gave one answer, as a
-- fraction of the question's points (0 = wrong, 1 = full
-- marks). The sheet's final score is
--   sum(score * points) / sum(points) * 100
-- and the same formula per question type gives the multiple
-- choice / short answer / essay breakdown. NULL until graded.
--
-- A lecturer may correct an answer's text when OCR misread
-- it. The pipeline's text is kept in original_answer_text the
-- first time, corrected_at records the last correction, and
-- the API clears the answer's score and the sheet's final
-- score because they were computed from the wrong text.
-- Scores themselves are still written only by the pipeline.
-- =========================================================

ALTER TABLE answers
    ADD COLUMN score DOUBLE PRECISION,
    ADD COLUMN original_answer_text TEXT,
    ADD COLUMN corrected_at TIMESTAMPTZ,
    ADD CONSTRAINT check_answers_score
        CHECK (score >= 0 AND score <= 1);
