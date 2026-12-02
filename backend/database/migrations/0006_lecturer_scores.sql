-- =========================================================
-- Migration 0006: lecturer scores and semantic similarity
-- =========================================================
-- lecturer_score: the lecturer's decision for one answer, as a
-- fraction of the question's points (0-1). It overrides the
-- pipeline's `score`; the pipeline never writes it. Whenever
-- it changes, the API recomputes the sheet's final score as
--   sum(COALESCE(lecturer_score, score) * points) / sum(points) * 100
-- once every answered question has a score.
--
-- similarity: semantic similarity between the answer and the
-- answer key (0-1), written by the pipeline for short-answer
-- and essay questions and shown to the lecturer.
-- =========================================================

ALTER TABLE answers
    ADD COLUMN lecturer_score DOUBLE PRECISION,
    ADD COLUMN lecturer_scored_at TIMESTAMPTZ,
    ADD COLUMN similarity DOUBLE PRECISION,
    ADD CONSTRAINT check_answers_lecturer_score
        CHECK (lecturer_score >= 0 AND lecturer_score <= 1),
    ADD CONSTRAINT check_answers_similarity
        CHECK (similarity >= 0 AND similarity <= 1);
