-- =========================================================
-- Migration 0004: exam codes, question weights and uploaded files
-- =========================================================
-- Exam code: lecturers name uploaded files after it, e.g.
--   utsrekdat2026.zip containing utsrekdat2026_01.pdf, ...
-- Lowercase letters and digits only: `_` separates the code
-- from the student's NIM in file names. Unique across every
-- lecturer so a file name always points at exactly one exam.
-- Existing exams keep a NULL code until a lecturer sets one.
--
-- question_types: the question types the lecturer ticked when
-- creating the exam. Existing exams get every type so their
-- questions stay valid.
--
-- Files live in S3; the database stores only the object key
-- (never sent to clients) and display metadata.
-- =========================================================

ALTER TABLE exams
    ADD COLUMN exam_code VARCHAR(30),
    ADD COLUMN question_types TEXT[] NOT NULL
        DEFAULT ARRAY['multiple_choice', 'short_answer', 'essay'],
    ADD COLUMN question_paper_path TEXT,
    ADD COLUMN question_paper_filename TEXT,
    ADD COLUMN question_paper_uploaded_at TIMESTAMPTZ,
    ADD CONSTRAINT check_exams_code
        CHECK (exam_code ~ '^[a-z0-9]{3,30}$'),
    ADD CONSTRAINT unique_exam_code
        UNIQUE (exam_code),
    ADD CONSTRAINT check_exams_question_types
        CHECK (cardinality(question_types) > 0
               AND question_types <@ ARRAY['multiple_choice', 'short_answer', 'essay']),
    ADD CONSTRAINT unique_exam_question_paper_path
        UNIQUE (question_paper_path);

-- Weight of a question in the final 0-100 score:
--   score = sum(question_score * points) / sum(points) * 100
ALTER TABLE questions
    ADD COLUMN points NUMERIC(6, 2) NOT NULL DEFAULT 1,
    ADD CONSTRAINT check_questions_points
        CHECK (points > 0 AND points <= 1000);

-- Essay model answers do not fit in 255 characters.
ALTER TABLE answer_keys
    ALTER COLUMN correct_answer TYPE TEXT,
    ALTER COLUMN keywords TYPE TEXT;

ALTER TABLE answer_sheets
    ADD COLUMN original_filename TEXT,
    ADD COLUMN file_size_bytes BIGINT,
    ADD COLUMN file_uploaded_at TIMESTAMPTZ,
    ADD CONSTRAINT unique_answer_sheet_file_path
        UNIQUE (file_path);
