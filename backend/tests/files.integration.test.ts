import type pg from "pg";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import yazl from "yazl";
import { createApp } from "../src/app.js";
import { InMemoryStorage } from "../src/lib/storage.js";
import { textPdf } from "./helpers/pdf.js";
import { createSeededTestDatabase, hasTestDatabase } from "./helpers/test-database.js";

const ORIGIN = "http://localhost:3000";
const DEV_PASSWORD = "sipinter-dev";
// Seed data: Budi owns exams 1 (basdat2026, graded) and 2 (algopro2026, graded), Siti owns exam 3.
const BUDI = "budi.santoso@example.com";
const SITI = "siti.rahmawati@example.com";

// Real one-page PDFs: uploads are opened with pdf.js and damaged files refused.
const pdf = (text = "answer") => textPdf([text.replace(/[^A-Za-z0-9 ]/g, " ")]);

function makeZip(entries: { name: string; data: Buffer | string }[], { compress = true } = {}): Promise<Buffer> {
  const zip = new yazl.ZipFile();
  for (const entry of entries) zip.addBuffer(Buffer.from(entry.data), entry.name, { compress });
  zip.end();
  const chunks: Buffer[] = [];
  return new Promise((resolve, reject) => {
    zip.outputStream.on("data", (chunk: Buffer) => chunks.push(chunk));
    zip.outputStream.on("end", () => resolve(Buffer.concat(chunks)));
    zip.outputStream.on("error", reject);
  });
}

describe.skipIf(!hasTestDatabase)("exam codes, answer keys and file uploads (integration)", () => {
  let pool: pg.Pool;
  let storage: InMemoryStorage;
  let app: ReturnType<typeof createApp>;
  const cookies: Record<string, string> = {};

  beforeAll(async () => {
    pool = await createSeededTestDatabase();
    storage = new InMemoryStorage();
    app = createApp({
      db: pool,
      corsOrigins: [],
      appOrigin: ORIGIN,
      storage,
      uploadLimits: { maxPdfBytes: 2048, maxZipBytes: 64 * 1024, maxZipEntries: 20, maxZipTotalBytes: 32 * 1024 },
    });
    for (const email of [BUDI, SITI]) {
      const res = await request(app).post("/api/auth/login").set("Origin", ORIGIN).send({ email, password: DEV_PASSWORD });
      cookies[email] = (res.headers["set-cookie"] as unknown as string[])[0]!.split(";")[0]!;
    }
  });

  beforeEach(() => {
    storage.failing = false;
  });

  afterAll(async () => {
    await pool?.end();
  });

  const get = (path: string, as = BUDI) => request(app).get(path).set("Cookie", cookies[as]!);
  const post = (path: string, body: object, as = BUDI) =>
    request(app).post(path).set("Origin", ORIGIN).set("Cookie", cookies[as]!).send(body);
  const patch = (path: string, body: object, as = BUDI) =>
    request(app).patch(path).set("Origin", ORIGIN).set("Cookie", cookies[as]!).send(body);
  const del = (path: string, as = BUDI) => request(app).delete(path).set("Origin", ORIGIN).set("Cookie", cookies[as]!);
  const upload = (
    method: "post" | "put",
    path: string,
    file: { data: Buffer | string; name: string },
    fields: Record<string, string> = {},
    as = BUDI,
  ) => {
    let req = request(app)[method](path).set("Origin", ORIGIN).set("Cookie", cookies[as]!);
    for (const [name, value] of Object.entries(fields)) req = req.field(name, value);
    return req.attach("file", Buffer.from(file.data), { filename: file.name, contentType: "application/octet-stream" });
  };

  async function newExam(code: string, types = ["multiple_choice", "short_answer", "essay"]): Promise<number> {
    const res = await post("/api/exams", {
      exam_name: `Ujian ${code}`,
      exam_date: "2026-12-10",
      exam_code: code,
      question_types: types,
    });
    expect(res.status).toBe(201);
    return res.body.data.exam_id;
  }

  const storedKeys = (prefix: string) => [...storage.objects.keys()].filter((key) => key.startsWith(prefix));

  describe("exam code and question types", () => {
    it("validates the exam code and question types", async () => {
      const base = { exam_name: "Ujian", exam_date: "2026-12-01", question_types: ["essay"] };
      for (const exam_code of ["uts_2026", "ab", "uts 2026", "a".repeat(31)]) {
        expect((await post("/api/exams", { ...base, exam_code })).status).toBe(400);
      }
      expect((await post("/api/exams", { ...base, question_types: [] })).status).toBe(400);
      expect((await post("/api/exams", { ...base, question_types: ["true_false"] })).status).toBe(400);
      expect((await post("/api/exams", { exam_name: "Ujian", exam_date: "2026-12-01" })).status).toBe(400);
    });

    it("keeps exam codes unique across lecturers", async () => {
      const res = await post("/api/exams", {
        exam_name: "Ujian lain",
        exam_date: "2026-12-01",
        exam_code: "BasDat2026",
        question_types: ["essay"],
      }, SITI);
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe("EXAM_CODE_TAKEN");
      expect((await patch("/api/exams/3", { exam_code: "basdat2026" }, SITI)).body.error.code).toBe("EXAM_CODE_TAKEN");
    });

    it("refuses to untick a question type that questions still use", async () => {
      const res = await patch("/api/exams/1", { question_types: ["multiple_choice"] });
      expect(res.status).toBe(409);
      expect(res.body.error).toMatchObject({ code: "QUESTION_TYPE_IN_USE", details: { question_types: ["essay"] } });

      const ok = await patch("/api/exams/1", { question_types: ["essay", "multiple_choice"], exam_code: "basdat2026" });
      expect(ok.status).toBe(200);
    });

    it("only accepts questions of an enabled type, with a valid choice letter and weight", async () => {
      const disabled = await post("/api/exams/1/questions", {
        question_number: 40,
        question_type: "short_answer",
        question_text: "Soal",
      });
      expect(disabled.status).toBe(422);
      expect(disabled.body.error.code).toBe("QUESTION_TYPE_NOT_ENABLED");

      const badChoice = await post("/api/exams/1/questions", {
        question_number: 40,
        question_type: "multiple_choice",
        question_text: "Soal",
        answer_key: { correct_answer: "F" },
      });
      expect(badChoice.body.error.code).toBe("INVALID_CHOICE");

      const badPoints = await post("/api/exams/1/questions", {
        question_number: 40,
        question_type: "multiple_choice",
        question_text: "Soal",
        points: 1.555,
      });
      expect(badPoints.status).toBe(400);

      const created = await post("/api/exams/1/questions", {
        question_number: 40,
        question_type: "multiple_choice",
        question_text: "Soal",
        points: 2.5,
        answer_key: { correct_answer: "c" },
      });
      expect(created.status).toBe(201);
      expect(created.body.data).toMatchObject({ points: 2.5, answer_key: { correct_answer: "C", keywords: null } });
      expect((await del(`/api/exams/1/questions/${created.body.data.question_id}`)).status).toBe(204);
    });
  });

  describe("answer key CSV", () => {
    it("downloads an empty template named after the exam code", async () => {
      const res = await get("/api/exams/1/answer-key/template");
      expect(res.status).toBe(200);
      expect(res.headers["content-type"]).toBe("text/csv; charset=utf-8");
      expect(res.headers["content-disposition"]).toContain('filename="basdat2026_kunci.csv"');
      expect(res.text).toBe("﻿nomor;tipe;pertanyaan;kunci_jawaban;bobot;kata_kunci\r\n");
      expect((await get("/api/exams/3/answer-key/template")).status).toBe(404);
    });

    it("imports questions and answer keys, replacing the old ones", async () => {
      const examId = await newExam("kuncicsv2026");
      await post(`/api/exams/${examId}/questions`, { question_number: 99, question_type: "essay", question_text: "Lama" });

      const csv = [
        "﻿Nomor;Tipe;Pertanyaan;Kunci Jawaban;Bobot;Kata Kunci",
        '2;isian;"Bahasa query; standar";SQL;2,5;sql, structured query language',
        "1;PILGAN;Apa kepanjangan ETL?;b;;abaikan",
        ";;;;;",
        '3;uraian;"Jelaskan ""data lake"".";"Baris satu\nbaris dua";10;skema',
        "",
      ].join("\r\n");
      const res = await upload("post", `/api/exams/${examId}/answer-key`, { data: csv, name: "kunci.csv" });
      expect(res.status).toBe(201);
      expect(res.body.data).toMatchObject({
        question_count: 3,
        by_type: { multiple_choice: 1, short_answer: 1, essay: 1 },
        total_points: 13.5,
      });
      expect(res.body.data.questions).toEqual([
        expect.objectContaining({
          question_number: 1,
          question_type: "multiple_choice",
          question_text: "Apa kepanjangan ETL?",
          points: 1,
          answer_key: { correct_answer: "B", keywords: null },
        }),
        expect.objectContaining({
          question_number: 2,
          question_type: "short_answer",
          question_text: "Bahasa query; standar",
          points: 2.5,
          answer_key: { correct_answer: "SQL", keywords: "sql, structured query language" },
        }),
        expect.objectContaining({
          question_number: 3,
          question_text: 'Jelaskan "data lake".',
          answer_key: { correct_answer: "Baris satu\nbaris dua", keywords: "skema" },
        }),
      ]);
      expect((await get(`/api/exams/${examId}`)).body.data).toMatchObject({ question_count: 3, total_points: 13.5 });

      // A comma-separated file saved as Windows-1252 works too.
      const latin = Buffer.from("nomor,tipe,pertanyaan,kunci_jawaban\n1,uraian,Apa itu caf\xe9?,Tempat minum kopi\n", "latin1");
      const second = await upload("post", `/api/exams/${examId}/answer-key`, { data: latin, name: "kunci.csv" });
      expect(second.status).toBe(201);
      expect(second.body.data.questions).toEqual([
        expect.objectContaining({ question_number: 1, question_text: "Apa itu café?", points: 1 }),
      ]);
    });

    it("reports every invalid row and saves nothing", async () => {
      const examId = await newExam("kuncisalah2026", ["multiple_choice", "short_answer"]);
      const csv = [
        "nomor;tipe;pertanyaan;kunci_jawaban;bobot",
        "1;pilgan;Soal;F;1",
        "1;isian;Soal;jawab;0",
        "x;uraian;;;-1",
        "4;essay;Soal;jawab;1001",
      ].join("\n");
      const res = await upload("post", `/api/exams/${examId}/answer-key`, { data: csv, name: "kunci.csv" });
      expect(res.status).toBe(422);
      expect(res.body.error.code).toBe("INVALID_ANSWER_KEY");
      const errors = res.body.error.details.errors as { row: number; column: string; code: string }[];
      expect(errors.map((error) => `${error.row}:${error.column}:${error.code}`)).toEqual([
        "2:kunci_jawaban:INVALID_CHOICE",
        "3:nomor:DUPLICATE_NUMBER",
        "3:bobot:INVALID_POINTS",
        "4:nomor:INVALID_NUMBER",
        "4:tipe:TYPE_NOT_ENABLED",
        "4:pertanyaan:MISSING_QUESTION",
        "4:kunci_jawaban:MISSING_ANSWER",
        "4:bobot:INVALID_POINTS",
        "5:tipe:TYPE_NOT_ENABLED",
        "5:bobot:INVALID_POINTS",
      ]);
      expect((await get(`/api/exams/${examId}/questions`)).body.data).toEqual([]);
    });

    it("rejects files that are not a usable CSV", async () => {
      const examId = await newExam("kuncifile2026");
      const path = `/api/exams/${examId}/answer-key`;
      const header = await upload("post", path, { data: "no;soal;jawaban\n1;a;b\n", name: "kunci.csv" });
      expect(header.body.error).toMatchObject({ code: "INVALID_CSV_HEADER", details: { missing: ["nomor", "tipe", "pertanyaan", "kunci_jawaban"] } });
      expect((await upload("post", path, { data: "nomor;tipe;pertanyaan;kunci_jawaban\n", name: "k.csv" })).body.error.code).toBe(
        "EMPTY_ANSWER_KEY",
      );
      const excel = await upload("post", path, { data: await makeZip([{ name: "xl/workbook.xml", data: "<x/>" }]), name: "k.xlsx" });
      expect(excel.status).toBe(415);
      expect((await upload("post", path, { data: "a\0b", name: "k.csv" })).body.error.code).toBe("INVALID_CSV");
      expect((await post(path, { nomor: 1 })).status).toBe(415);
    });

    it("refuses to replace the answer key of an exam that has been graded", async () => {
      const csv = "nomor;tipe;pertanyaan;kunci_jawaban\n1;uraian;Soal;Jawab\n";
      const res = await upload("post", "/api/exams/1/answer-key", { data: csv, name: "kunci.csv" });
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe("EXAM_ALREADY_GRADED");
      expect((await get("/api/exams/1/questions")).body.data).toHaveLength(5);
    });
  });

  describe("question paper", () => {
    it("uploads, shows, replaces and deletes the question paper PDF", async () => {
      const examId = await newExam("soalpdf2026");
      const path = `/api/exams/${examId}/question-paper`;
      expect((await get(path)).body.error.code).toBe("QUESTION_PAPER_NOT_FOUND");

      const first = await upload("put", path, { data: pdf("soal 1"), name: "Soal UTS.pdf" });
      expect(first.status).toBe(200);
      expect(first.body.data.question_paper).toEqual({ filename: "Soal UTS.pdf", uploaded_at: expect.any(String) });
      expect(JSON.stringify(first.body)).not.toContain("question-paper/");
      const [firstKey] = storedKeys(`exams/exam-${examId}/question-paper/`);
      expect(storage.objects.get(firstKey!)?.contentType).toBe("application/pdf");

      const view = await get(path);
      expect(view.status).toBe(302);
      expect(view.headers.location).toBe(`https://storage.test/${firstKey}?expires=300`);

      await upload("put", path, { data: pdf("soal 2"), name: "soal-revisi.pdf" });
      const keys = storedKeys(`exams/exam-${examId}/question-paper/`);
      expect(keys).toHaveLength(1);
      expect(keys[0]).not.toBe(firstKey);

      expect((await del(path)).status).toBe(204);
      expect(storedKeys(`exams/exam-${examId}/`)).toEqual([]);
      expect((await get(`/api/exams/${examId}`)).body.data.question_paper).toBeNull();
      expect((await del(path)).status).toBe(404);
    });

    it("accepts only a PDF within the size limit, from the exam owner", async () => {
      const examId = await newExam("soaltolak2026");
      const path = `/api/exams/${examId}/question-paper`;
      expect((await upload("put", path, { data: "hello", name: "soal.pdf" })).body.error.code).toBe("UNSUPPORTED_FILE_TYPE");
      const big = Buffer.concat([pdf(), Buffer.alloc(4096)]);
      const tooLarge = await upload("put", path, { data: big, name: "soal.pdf" });
      expect(tooLarge.status).toBe(413);
      expect(tooLarge.body.error.code).toBe("FILE_TOO_LARGE");
      expect((await upload("put", path, { data: pdf(), name: "soal.pdf" }, {}, SITI)).status).toBe(404);
      expect(storedKeys(`exams/exam-${examId}/`)).toEqual([]);
    });
  });

  describe("answer sheet uploads", () => {
    it("stores one student's PDF and creates the answer sheet", async () => {
      const examId = await newExam("satupdf2026");
      const res = await upload("post", `/api/exams/${examId}/answer-sheets/upload`, {
        data: pdf("mahasiswa 07"),
        name: "SatuPDF2026_07.PDF",
      });
      expect(res.status).toBe(201);
      expect(res.body.data).toEqual({
        uploaded: [{ answer_sheet_id: expect.any(Number), student_id: "07", filename: "SatuPDF2026_07.PDF", replaced: false }],
        skipped: [],
        // No active AI provider in tests, so nothing is queued automatically.
        grading_queued: 0,
      });

      const list = await get(`/api/exams/${examId}/answer-sheets`);
      expect(list.body.data).toEqual([
        expect.objectContaining({
          student_id: "07",
          student_name: "Mahasiswa 07",
          has_file: true,
          original_filename: "SatuPDF2026_07.PDF",
          file_uploaded_at: expect.any(String),
          verification_status: "pending",
          score: null,
        }),
      ]);
      expect(JSON.stringify(list.body)).not.toContain("exams/exam-");
      expect(storedKeys(`exams/exam-${examId}/answer-sheets/07/`)).toHaveLength(1);
    });

    it("checks the file name, type and student before storing anything", async () => {
      const examId = await newExam("cekpdf2026");
      const path = `/api/exams/${examId}/answer-sheets/upload`;
      const cases: [{ data: Buffer | string; name: string }, number, string][] = [
        [{ data: pdf(), name: "jawaban_07.pdf" }, 422, "EXAM_CODE_MISMATCH"],
        [{ data: pdf(), name: "cekpdf2026-07.pdf" }, 422, "INVALID_FILENAME"],
        [{ data: pdf(), name: "cekpdf2026.zip" }, 422, "INVALID_FILENAME"],
        [{ data: pdf(), name: "cekpdf2026_7.pdf" }, 422, "UNKNOWN_STUDENT"],
        [{ data: "not a pdf", name: "cekpdf2026_07.pdf" }, 415, "UNSUPPORTED_FILE_TYPE"],
        // Starts like a PDF but cannot be opened.
        [{ data: "%PDF-1.4\nrusak\n%%EOF\n", name: "cekpdf2026_07.pdf" }, 422, "INVALID_PDF"],
        [{ data: pdf(), name: "99999.pdf" }, 422, "UNKNOWN_STUDENT"],
        [{ data: Buffer.concat([pdf(), Buffer.alloc(4096)]), name: "cekpdf2026_07.pdf" }, 413, "FILE_TOO_LARGE"],
      ];
      for (const [file, status, code] of cases) {
        const res = await upload("post", path, file);
        expect([res.status, res.body.error.code]).toEqual([status, code]);
      }
      expect((await post(path, { file: "x" })).status).toBe(415);
      const empty = await request(app).post(path).set("Origin", ORIGIN).set("Cookie", cookies[BUDI]!).field("replace", "true");
      expect(empty.status).toBe(400);
      expect((await upload("post", path, { data: pdf(), name: "cekpdf2026_07.pdf" }, { replace: "yes" })).status).toBe(400);
      expect(storedKeys(`exams/exam-${examId}/`)).toEqual([]);
      expect((await get(`/api/exams/${examId}/answer-sheets`)).body.data).toEqual([]);
    });

    it("keeps an existing file unless replace is set, and never replaces a verified sheet", async () => {
      const examId = await newExam("gantifile2026");
      const path = `/api/exams/${examId}/answer-sheets/upload`;
      const file = { data: pdf("v1"), name: "gantifile2026_08.pdf" };
      const first = await upload("post", path, file);
      const sheetId = first.body.data.uploaded[0].answer_sheet_id;
      const [firstKey] = storedKeys(`exams/exam-${examId}/answer-sheets/08/`);

      const again = await upload("post", path, file);
      expect([again.status, again.body.error.code]).toEqual([409, "ANSWER_SHEET_HAS_FILE"]);

      // Pretend the grading pipeline ran.
      await pool.query("INSERT INTO scores (answer_sheet_id, score) VALUES ($1, 80)", [sheetId]);
      const replaced = await upload("post", path, { data: pdf("v2"), name: "gantifile2026_08.pdf" }, { replace: "true" });
      expect(replaced.status).toBe(201);
      expect(replaced.body.data.uploaded[0]).toMatchObject({ answer_sheet_id: sheetId, replaced: true });
      const keys = storedKeys(`exams/exam-${examId}/answer-sheets/08/`);
      expect(keys).toHaveLength(1);
      expect(keys[0]).not.toBe(firstKey);
      expect(storage.objects.get(keys[0]!)?.body.toString()).toContain("v2");
      const { rowCount } = await pool.query("SELECT 1 FROM scores WHERE answer_sheet_id = $1", [sheetId]);
      expect(rowCount).toBe(0);

      await pool.query("INSERT INTO scores (answer_sheet_id, score) VALUES ($1, 90)", [sheetId]);
      await patch(`/api/answer-sheets/${sheetId}`, { verification_status: "verified" });
      const verified = await upload("post", path, file, { replace: "true" });
      expect([verified.status, verified.body.error.code]).toEqual([409, "ANSWER_SHEET_VERIFIED"]);
    });

    it("attaches the file to a sheet registered without one", async () => {
      const examId = await newExam("daftar2026");
      const registered = await post(`/api/exams/${examId}/answer-sheets`, { student_id: "09" });
      const res = await upload("post", `/api/exams/${examId}/answer-sheets/upload`, { data: pdf(), name: "daftar2026_09.pdf" });
      expect(res.status).toBe(201);
      expect(res.body.data.uploaded[0]).toMatchObject({
        answer_sheet_id: registered.body.data.answer_sheet_id,
        replaced: false,
      });
    });

    it("reads a ZIP file by file and reports what was skipped", async () => {
      const examId = await newExam("ziputs2026");
      const zip = await makeZip([
        { name: "ziputs2026_01.pdf", data: pdf("01") },
        { name: "ZIPUTS2026_02.pdf", data: pdf("02") },
        { name: "kelas A/ziputs2026_03.pdf", data: pdf("03") },
        { name: "kelas B/ziputs2026_01.pdf", data: pdf("01 again") },
        { name: "ziputs2026_999.pdf", data: pdf() },
        { name: "lain2026_04.pdf", data: pdf() },
        { name: "ziputs2026_05.pdf", data: "not really a pdf" },
        { name: "ziputs2026_06.pdf", data: Buffer.concat([pdf(), Buffer.alloc(4096)]) },
        { name: "catatan.txt", data: "hello" },
        { name: "__MACOSX/._ziputs2026_01.pdf", data: "resource fork" },
        { name: ".DS_Store", data: "x" },
      ]);
      const res = await upload("post", `/api/exams/${examId}/answer-sheets/upload`, { data: zip, name: "ZipUTS2026.zip" });
      expect(res.status).toBe(201);
      expect(res.body.data.uploaded.map((sheet: { student_id: string }) => sheet.student_id)).toEqual(["01", "02", "03"]);
      expect(
        res.body.data.skipped.map((entry: { filename: string; code: string }) => `${entry.filename}:${entry.code}`),
      ).toEqual([
        "catatan.txt:NOT_A_PDF",
        "lain2026_04.pdf:EXAM_CODE_MISMATCH",
        "ziputs2026_01.pdf:DUPLICATE_STUDENT",
        "ziputs2026_05.pdf:NOT_A_PDF",
        "ziputs2026_06.pdf:FILE_TOO_LARGE",
        "ziputs2026_999.pdf:UNKNOWN_STUDENT",
      ]);
      expect(storedKeys(`exams/exam-${examId}/answer-sheets/`)).toHaveLength(3);

      // Uploading the same ZIP again changes nothing.
      const again = await upload("post", `/api/exams/${examId}/answer-sheets/upload`, { data: zip, name: "ziputs2026.zip" });
      expect(again.status).toBe(200);
      expect(again.body.data.uploaded).toEqual([]);
      expect(again.body.data.skipped.filter((entry: { code: string }) => entry.code === "ANSWER_SHEET_HAS_FILE")).toHaveLength(3);
      expect(storedKeys(`exams/exam-${examId}/answer-sheets/`)).toHaveLength(3);
    });

    it("recognizes an uncompressed ZIP even though it starts with PDF bytes", async () => {
      const examId = await newExam("zipstored2026");
      const zip = await makeZip([{ name: "zipstored2026_20.pdf", data: pdf() }], { compress: false });
      expect(zip.subarray(0, 200).includes("%PDF-")).toBe(true);
      const res = await upload("post", `/api/exams/${examId}/answer-sheets/upload`, { data: zip, name: "zipstored2026.zip" });
      expect(res.status).toBe(201);
      expect(res.body.data.uploaded.map((sheet: { student_id: string }) => sheet.student_id)).toEqual(["20"]);
    });

    it("rejects ZIPs with the wrong name, broken data or too much content", async () => {
      const examId = await newExam("zipjelek2026");
      const path = `/api/exams/${examId}/answer-sheets/upload`;
      const zip = await makeZip([{ name: "zipjelek2026_01.pdf", data: pdf() }]);
      expect((await upload("post", path, { data: zip, name: "lain2026.zip" })).body.error.code).toBe("EXAM_CODE_MISMATCH");
      expect((await upload("post", path, { data: zip, name: "zipjelek2026_01.pdf" })).body.error.code).toBe("INVALID_FILENAME");

      const broken = Buffer.concat([Buffer.from("PK\x03\x04", "latin1"), Buffer.alloc(100, 1)]);
      expect((await upload("post", path, { data: broken, name: "zipjelek2026.zip" })).body.error.code).toBe("INVALID_ZIP");

      const many = await makeZip(
        Array.from({ length: 21 }, (_, i) => ({ name: `zipjelek2026_${String(i + 1).padStart(2, "0")}.pdf`, data: pdf() })),
      );
      expect((await upload("post", path, { data: many, name: "zipjelek2026.zip" })).body.error.code).toBe("ZIP_TOO_MANY_FILES");

      // Highly compressible files: small ZIP, large once extracted.
      const bomb = await makeZip(
        Array.from({ length: 20 }, (_, i) => ({
          name: `zipjelek2026_${String(i + 1).padStart(2, "0")}.pdf`,
          data: Buffer.concat([pdf(), Buffer.alloc(1400, 32)]),
        })),
      );
      expect((await upload("post", path, { data: bomb, name: "zipjelek2026.zip" })).body.error.code).toBe("ZIP_TOO_LARGE");
      expect(storedKeys(`exams/exam-${examId}/`)).toEqual([]);
    });

    it("needs an exam code and the exam owner", async () => {
      await pool.query("UPDATE exams SET exam_code = NULL WHERE exam_id = 2");
      const noCode = await upload("post", "/api/exams/2/answer-sheets/upload", { data: pdf(), name: "algopro2026_01.pdf" });
      expect([noCode.status, noCode.body.error.code]).toEqual([409, "EXAM_CODE_MISSING"]);
      await pool.query("UPDATE exams SET exam_code = 'algopro2026' WHERE exam_id = 2");

      const other = await upload("post", "/api/exams/3/answer-sheets/upload", { data: pdf(), name: "rpl2026_01.pdf" });
      expect([other.status, other.body.error.code]).toEqual([404, "EXAM_NOT_FOUND"]);

      const anonymous = await request(app)
        .post("/api/exams/2/answer-sheets/upload")
        .set("Origin", ORIGIN)
        .attach("file", pdf(), "algopro2026_01.pdf");
      expect(anonymous.status).toBe(401);

      const foreign = await request(app)
        .post("/api/exams/2/answer-sheets/upload")
        .set("Origin", "https://evil.example")
        .set("Cookie", cookies[BUDI]!)
        .attach("file", pdf(), "algopro2026_01.pdf");
      expect(foreign.status).toBe(403);
    });

    it("leaves no answer sheet behind when storage is down", async () => {
      const examId = await newExam("s3mati2026");
      storage.failing = true;
      const res = await upload("post", `/api/exams/${examId}/answer-sheets/upload`, { data: pdf(), name: "s3mati2026_10.pdf" });
      expect([res.status, res.body.error.code]).toEqual([502, "STORAGE_UNAVAILABLE"]);
      expect((await get(`/api/exams/${examId}/answer-sheets`)).body.data).toEqual([]);
    });

    it("removes the stored PDF when the database write fails", async () => {
      const examId = await newExam("dbgagal2026");
      await pool.query("ALTER TABLE answer_sheets ADD CONSTRAINT test_reject_file CHECK (original_filename <> 'dbgagal2026_11.pdf')");
      try {
        const res = await upload("post", `/api/exams/${examId}/answer-sheets/upload`, { data: pdf(), name: "dbgagal2026_11.pdf" });
        expect(res.status).toBe(500);
        expect(storedKeys(`exams/exam-${examId}/`)).toEqual([]);
      } finally {
        await pool.query("ALTER TABLE answer_sheets DROP CONSTRAINT test_reject_file");
      }
    });
  });

  describe("viewing and deleting files", () => {
    it("redirects to the sheet's PDF and deletes it with the sheet", async () => {
      const examId = await newExam("lihat2026");
      const res = await upload("post", `/api/exams/${examId}/answer-sheets/upload`, { data: pdf(), name: "lihat2026_12.pdf" });
      const sheetId = res.body.data.uploaded[0].answer_sheet_id;
      const [key] = storedKeys(`exams/exam-${examId}/`);

      const view = await get(`/api/answer-sheets/${sheetId}/file`);
      expect(view.status).toBe(302);
      expect(view.headers.location).toBe(`https://storage.test/${key}?expires=300`);
      expect(view.headers["cache-control"]).toBe("no-store");
      expect((await get(`/api/answer-sheets/${sheetId}/file`, SITI)).status).toBe(404);

      expect((await del(`/api/answer-sheets/${sheetId}`)).status).toBe(204);
      expect(storage.objects.has(key!)).toBe(false);
      expect((await get(`/api/answer-sheets/${sheetId}/file`)).status).toBe(404);

      const registered = await post(`/api/exams/${examId}/answer-sheets`, { student_id: "13" });
      const noFile = await get(`/api/answer-sheets/${registered.body.data.answer_sheet_id}/file`);
      expect(noFile.body.error.code).toBe("ANSWER_SHEET_FILE_NOT_FOUND");
    });

    it("deletes every file of an exam with the exam", async () => {
      const examId = await newExam("hapus2026");
      await upload("put", `/api/exams/${examId}/question-paper`, { data: pdf(), name: "soal.pdf" });
      await upload("post", `/api/exams/${examId}/answer-sheets/upload`, {
        data: await makeZip([
          { name: "hapus2026_14.pdf", data: pdf() },
          { name: "hapus2026_15.pdf", data: pdf() },
        ]),
        name: "hapus2026.zip",
      });
      expect(storedKeys(`exams/exam-${examId}/`)).toHaveLength(3);
      const otherExam = storage.objects.size - 3;

      expect((await del(`/api/exams/${examId}`)).status).toBe(204);
      expect(storedKeys(`exams/exam-${examId}/`)).toEqual([]);
      expect(storage.objects.size).toBe(otherExam);
    });
  });

  it("answers 503 when no storage is configured", async () => {
    const bare = createApp({ db: pool, corsOrigins: [], appOrigin: ORIGIN });
    const examId = await newExam("tanpas3x2026");
    const res = await request(bare)
      .post(`/api/exams/${examId}/answer-sheets/upload`)
      .set("Origin", ORIGIN)
      .set("Cookie", cookies[BUDI]!)
      .attach("file", pdf(), "tanpas3x2026_16.pdf");
    expect([res.status, res.body.error.code]).toEqual([503, "STORAGE_NOT_CONFIGURED"]);
  });
});
