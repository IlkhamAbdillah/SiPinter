import { randomBytes } from "node:crypto";
import type pg from "pg";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { InMemoryStorage } from "../src/lib/storage.js";
import { AiError, type CompletionRequest, type VisionModel } from "../src/modules/grading/ai-client.js";
import { GradingWorker } from "../src/modules/grading/grading.worker.js";
import { textPdf } from "./helpers/pdf.js";
import { createSeededTestDatabase, hasTestDatabase } from "./helpers/test-database.js";

const ORIGIN = "http://localhost:3000";
const DEV_PASSWORD = "sipinter-dev";
const ADMIN = "andi.pratama@example.com";
const BUDI = "budi.santoso@example.com";
const SITI = "siti.rahmawati@example.com";
const CODE = "gradetest2026";

const ANSWER_KEY = [
  "nomor;tipe;pertanyaan;kunci_jawaban;bobot;kata_kunci",
  "1;pilgan;Ibu kota Indonesia?;B;1;",
  "2;isian;Bahasa query basis data?;SQL;1;",
  "3;uraian;Jelaskan normalisasi.;Mengurangi redundansi data;2;redundansi",
].join("\n");

/** Answers per NIM the fake OCR "reads". */
const SHEETS: Record<string, { number: number; text: string | null }[]> = {
  "01": [
    { number: 1, text: "B" },
    { number: 2, text: "sql" },
    { number: 3, text: "Supaya data tidak dobel" },
  ],
  "02": [
    { number: 1, text: "C" },
    { number: 2, text: "Structured Query Language" },
    { number: 3, text: null },
  ],
  "03": [{ number: 1, text: "A" }],
};
/** Per-page answers for a NIM; takes precedence over SHEETS (which answers the same on every page). */
const PAGES: Record<string, { number: number; text: string | null; confidence?: number }[][]> = {};
/** What the fake model "reads" from a question paper. */
const EXTRACTED = [
  { number: 1, type: "multiple_choice", text: "Ibu kota Indonesia?\nA. Bandung\nB. Jakarta", answer: "B", points: null },
  { number: 2, type: "essay", text: "Jelaskan normalisasi.", answer: null, points: 2 },
  { number: 3, type: "short_answer", text: "Bahasa query?", answer: "SQL", points: null },
];

describe.skipIf(!hasTestDatabase)("automatic grading (integration)", () => {
  let pool: pg.Pool;
  const storage = new InMemoryStorage();
  const encryptionKey = randomBytes(32);
  let app: ReturnType<typeof createApp>;
  let worker: GradingWorker;
  let examId: number;
  const cookies: Record<string, string> = {};
  let notified = 0;

  /** Fake model: OCR answers by the NIM printed on the page, grades every free-text item 0.5. */
  const requests: CompletionRequest[] = [];
  let failNext: AiError | null = null;
  const model: VisionModel = {
    name: "fake/vision",
    async complete(req) {
      requests.push(req);
      if (failNext) {
        const error = failNext;
        failNext = null;
        throw error;
      }
      const base = { usage: { promptTokens: 100, completionTokens: 10, cost: 0.0001 }, model: "fake/vision", durationMs: 1, finishReason: "stop" };
      if (req.images?.length && req.system.includes("question paper")) {
        return { ...base, text: JSON.stringify({ questions: EXTRACTED }) };
      }
      if (req.images?.length) {
        const nim = currentNim;
        const page = Number(/page (\d+) of/.exec(req.prompt)?.[1] ?? "1");
        const answers = PAGES[nim] ? (PAGES[nim][page - 1] ?? []) : (SHEETS[nim] ?? []);
        return { ...base, text: JSON.stringify({ answers }) };
      }
      const items = JSON.parse(req.prompt.slice(req.prompt.indexOf("["))) as { number: number }[];
      return {
        ...base,
        text: JSON.stringify({
          grades: items.map((item) => ({ number: item.number, score: 0.5, similarity: 0.6, reason: `Alasan soal ${item.number}.` })),
        }),
      };
    },
  };
  // The worker grades one sheet at a time; tests set which student's answers the fake OCR returns.
  let currentNim = "01";

  const get = (path: string, as = BUDI) => request(app).get(path).set("Cookie", cookies[as]!);
  const send = (method: "post" | "put" | "patch" | "delete", path: string, body?: object, as = BUDI) => {
    const req = request(app)[method](path).set("Origin", ORIGIN).set("Cookie", cookies[as]!);
    return body ? req.send(body) : req;
  };
  const upload = (path: string, name: string, data: Buffer | string, fields: Record<string, string> = {}) => {
    let req = request(app).post(path).set("Origin", ORIGIN).set("Cookie", cookies[BUDI]!);
    for (const [key, value] of Object.entries(fields)) req = req.field(key, value);
    return req.attach("file", Buffer.from(data), { filename: name, contentType: "application/octet-stream" });
  };

  async function gradeNext(nim: string) {
    currentNim = nim;
    expect(await worker.runOnce()).toBe(true);
  }

  async function sheetOf(nim: string) {
    const list = await get(`/api/exams/${examId}/answer-sheets`);
    return list.body.data.find((sheet: { student_id: string }) => sheet.student_id === nim);
  }

  beforeAll(async () => {
    pool = await createSeededTestDatabase();
    app = createApp({
      db: pool,
      corsOrigins: [],
      appOrigin: ORIGIN,
      storage,
      settings: { encryptionKey, fetch: (async () => new Response("{}")) as typeof fetch },
      notifyGrading: () => {
        notified += 1;
      },
      createModel: () => model,
    });
    worker = new GradingWorker({ db: pool, storage, settings: { encryptionKey }, createModel: () => model, log: () => {} });
    for (const email of [ADMIN, BUDI, SITI]) {
      const res = await request(app).post("/api/auth/login").set("Origin", ORIGIN).send({ email, password: DEV_PASSWORD });
      cookies[email] = (res.headers["set-cookie"] as unknown as string[])[0]!.split(";")[0]!;
    }

    const exam = await send("post", "/api/exams", {
      exam_name: "Ujian grading",
      exam_date: "2026-12-10",
      exam_code: CODE,
      question_types: ["multiple_choice", "short_answer", "essay"],
    });
    examId = exam.body.data.exam_id;
    expect((await upload(`/api/exams/${examId}/answer-key`, "kunci.csv", ANSWER_KEY)).status).toBe(201);
    for (const nim of Object.keys(SHEETS)) {
      const res = await upload(`/api/exams/${examId}/answer-sheets/upload`, `${CODE}_${nim}.pdf`, textPdf([`NIM ${nim}`]));
      expect(res.status).toBe(201);
    }
  });

  beforeEach(() => {
    requests.length = 0;
    failNext = null;
  });

  afterAll(async () => {
    await pool?.end();
  });

  it("refuses to start without an active AI provider", async () => {
    const res = await send("post", `/api/exams/${examId}/grading`, {});
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("AI_PROVIDER_NOT_CONFIGURED");
    const overview = await get(`/api/exams/${examId}/grading`);
    expect(overview.body.data).toMatchObject({ blocked_by: "AI_PROVIDER_NOT_CONFIGURED", needs_grading: 3, provider: null });
  });

  it("lets an admin configure OpenRouter as the provider", async () => {
    const saved = await send("put", "/api/settings/ai/openrouter", { model: "fake/vision", api_key: "sk-or-test" }, ADMIN);
    expect(saved.status).toBe(200);
    expect((await send("put", "/api/settings/ai/active", { provider: "openrouter" }, ADMIN)).status).toBe(200);
    const overview = await get(`/api/exams/${examId}/grading`);
    expect(overview.body.data).toMatchObject({ blocked_by: null, provider: { provider: "openrouter", model: "fake/vision" } });
  });

  it("hides another lecturer's exam and validates the trial size", async () => {
    expect((await get(`/api/exams/${examId}/grading`, SITI)).status).toBe(404);
    expect((await send("post", `/api/exams/${examId}/grading`, {}, SITI)).status).toBe(404);
    expect((await send("post", `/api/exams/${examId}/grading`, { limit: 0 })).status).toBe(400);
    expect((await send("post", `/api/exams/${examId}/grading`, { limit: "2" })).status).toBe(400);
  });

  it("queues only the requested number of sheets, by NIM", async () => {
    const res = await send("post", `/api/exams/${examId}/grading`, { limit: 2 });
    expect(res.status).toBe(202);
    expect(res.body.data).toMatchObject({ queued_now: 2, queued: 2, not_graded: 1 });
    expect(notified).toBe(1);
    expect((await sheetOf("01")).grading_status).toBe("queued");
    expect((await sheetOf("03")).grading_status).toBe("not_graded");
  });

  it("grades a sheet: OCR text, code-graded multiple choice, model-graded essay, reasons and final score", async () => {
    await gradeNext("01");
    const sheet = await sheetOf("01");
    expect(sheet).toMatchObject({ grading_status: "graded", grading_error: null, score: 75 });

    const detail = await get(`/api/answer-sheets/${sheet.answer_sheet_id}`);
    const answers = detail.body.data.answers.map((a: Record<string, unknown>) => [
      a.question_number,
      a.student_answer_text,
      a.score,
      a.similarity,
      a.grading_note,
    ]);
    expect(answers).toEqual([
      [1, "B", 1, null, null],
      [2, "sql", 1, 1, "Sama dengan kunci jawaban."],
      [3, "Supaya data tidak dobel", 0.5, 0.6, "Alasan soal 3."],
    ]);
    // One OCR call (one page) and one grading call (the essay only); OCR never sees the key.
    expect(requests).toHaveLength(2);
    expect(requests[0]!.prompt).not.toContain("Mengurangi redundansi");

    const runs = await pool.query("SELECT status, model_calls, page_count, provider FROM grading_runs WHERE answer_sheet_id = $1", [
      sheet.answer_sheet_id,
    ]);
    expect(runs.rows).toEqual([{ status: "graded", model_calls: 2, page_count: 1, provider: "openrouter" }]);
  });

  it("marks a failed sheet with an error code and stops the queue when the key is rejected", async () => {
    await send("post", `/api/exams/${examId}/grading`, {}); // queues 03 as well
    failNext = new AiError("AI_AUTH_REJECTED", "rejected", 401);
    await gradeNext("02");
    expect(await sheetOf("02")).toMatchObject({ grading_status: "failed", grading_error: "AI_AUTH_REJECTED", score: null });
    expect(await sheetOf("03")).toMatchObject({ grading_status: "failed", grading_error: "AI_AUTH_REJECTED" });
    expect(await worker.runOnce()).toBe(false);
  });

  it("retries failed sheets and treats a blank answer as 0", async () => {
    const res = await send("post", `/api/exams/${examId}/grading`, { limit: 1 });
    expect(res.body.data.queued_now).toBe(1);
    await gradeNext("02");
    const sheet = await sheetOf("02");
    // Q1 wrong (0), Q2 model 0.5, Q3 blank (0): 0.5 / 4 points.
    expect(sheet).toMatchObject({ grading_status: "graded", score: 12.5 });
  });

  it("keeps corrected text and lecturer scores, and regrades a corrected sheet", async () => {
    const sheet = await sheetOf("01");
    const detail = await get(`/api/answer-sheets/${sheet.answer_sheet_id}`);
    const [q1, , q3] = detail.body.data.answers as { question_id: number }[];
    // A corrected multiple-choice answer is scored in code right away, no AI needed.
    const mc = await send("put", `/api/answer-sheets/${sheet.answer_sheet_id}/answers/${q1!.question_id}`, {
      student_answer_text: "c",
    });
    expect(mc.body.data.answers[0]).toMatchObject({ student_answer_text: "c", score: 0 });
    expect(mc.body.data.score).not.toBeNull();
    await send("put", `/api/answer-sheets/${sheet.answer_sheet_id}/answers/${q3!.question_id}`, {
      student_answer_text: "Mengurangi redundansi",
    });
    // The corrected essay goes back to the AI at once, without reading the PDF again.
    expect((await sheetOf("01")).grading_status).toBe("queued");
    const noNote = await send("put", `/api/answer-sheets/${sheet.answer_sheet_id}/answers/${q1!.question_id}/score`, { points: 0 });
    expect(noNote.status).toBe(400);
    await send("put", `/api/answer-sheets/${sheet.answer_sheet_id}/answers/${q1!.question_id}/score`, {
      points: 0,
      note: "Jawaban salah",
    });
    expect((await sheetOf("01")).score).toBeNull();

    requests.length = 0;
    await gradeNext("01");
    // One grading call with the corrected text, no OCR.
    expect(requests).toHaveLength(1);
    expect(requests[0]!.images).toBeUndefined();
    expect(requests[0]!.prompt).toContain("Mengurangi redundansi");
    const regraded = (await get(`/api/answer-sheets/${sheet.answer_sheet_id}`)).body.data.answers as Record<string, unknown>[];
    expect(regraded[2]).toMatchObject({ student_answer_text: "Mengurangi redundansi", score: 0.5 });
    expect(regraded[0]).toMatchObject({ lecturer_score: 0, lecturer_note: "Jawaban salah" });
    expect((await sheetOf("01")).score).toBe(50);

    const overview = await get(`/api/exams/${examId}/grading`);
    // Only 03 (failed) needs the AI.
    expect(overview.body.data.needs_grading).toBe(1);

    // Ticked by the lecturer: read and graded again even though it was graded before.
    const picked = await send("post", `/api/exams/${examId}/grading`, { sheet_ids: [sheet.answer_sheet_id] });
    expect(picked.body.data.queued_now).toBe(1);
    requests.length = 0;
    await gradeNext("01");
    expect(requests[0]!.images).toHaveLength(1);
    const after = await get(`/api/answer-sheets/${sheet.answer_sheet_id}`);
    const answers = after.body.data.answers as Record<string, unknown>[];
    expect(answers[2]).toMatchObject({ student_answer_text: "Mengurangi redundansi", score: 0.5 });
    expect(answers[0]).toMatchObject({ student_answer_text: "c", lecturer_score: 0, score: 0 });
    // The essay was graded from the corrected text.
    expect(requests.at(-1)!.prompt).toContain("Mengurangi redundansi");
    // Q1 lecturer 0, Q2 1, Q3 0.5×2 → 2/4.
    expect((await sheetOf("01")).score).toBe(50);
  });

  it("never touches verified sheets and can cancel the queue", async () => {
    const sheet = await sheetOf("01");
    const verified = await send("patch", `/api/answer-sheets/${sheet.answer_sheet_id}`, { verification_status: "verified" });
    expect(verified.status).toBe(200);
    // Verifying keeps the system score of each short answer/essay as the lecturer's.
    const verifiedAnswers = verified.body.data.answers as Record<string, unknown>[];
    expect(verifiedAnswers[2]).toMatchObject({ score: 0.5, lecturer_score: 0.5 });
    expect(verifiedAnswers[1]!.lecturer_score).toBe(verifiedAnswers[1]!.score);
    expect(verified.body.data.score).toBe(50);

    const regrade = await send("post", `/api/exams/${examId}/grading`, { regrade: true });
    expect(regrade.body.data.queued_now).toBe(2); // 02 and 03, not the verified 01
    const cancelled = await send("delete", `/api/exams/${examId}/grading`);
    expect(cancelled.body.data).toMatchObject({ cancelled: 2, queued: 0, processing: 0 });
    expect((await sheetOf("02")).grading_status).toBe("graded");
    expect((await sheetOf("03")).grading_status).toBe("not_graded");
  });

  it("discards a result when the PDF was replaced while it was processed", async () => {
    await send("post", `/api/exams/${examId}/grading`, { limit: 1 }); // 03
    currentNim = "03";
    const slow: VisionModel = {
      name: "slow",
      async complete(req) {
        if (req.images?.length) {
          const res = await upload(`/api/exams/${examId}/answer-sheets/upload`, `${CODE}_03.pdf`, textPdf(["new"]), {
            replace: "true",
          });
          expect(res.status).toBe(201);
        }
        return model.complete(req);
      },
    };
    const racing = new GradingWorker({ db: pool, storage, settings: { encryptionKey }, createModel: () => slow, log: () => {} });
    expect(await racing.runOnce()).toBe(true);
    expect(await sheetOf("03")).toMatchObject({ grading_status: "queued", score: null });
    await gradeNext("03");
    expect(await sheetOf("03")).toMatchObject({ grading_status: "graded" });
  });

  it("stops a sheet while it is being processed and aborts the model call", async () => {
    await send("post", `/api/exams/${examId}/grading`, { limit: 1, regrade: true }); // 02
    let aborted = false;
    const hanging: VisionModel = {
      name: "hanging",
      complete: (req) =>
        new Promise((_resolve, reject) => {
          void send("delete", `/api/exams/${examId}/grading`).then(() => {});
          req.signal?.addEventListener("abort", () => {
            aborted = true;
            reject(new AiError("AI_CANCELLED", "stopped"));
          });
        }),
    };
    const stopping = new GradingWorker({
      db: pool,
      storage,
      settings: { encryptionKey },
      createModel: () => hanging,
      cancelCheckMs: 20,
      log: () => {},
    });
    expect(await stopping.runOnce()).toBe(true);
    expect(aborted).toBe(true);
    expect(await sheetOf("02")).toMatchObject({ grading_status: "graded", score: 12.5, grading_error: null });
    const runs = await pool.query(
      "SELECT status, error_code FROM grading_runs WHERE answer_sheet_id = $1 ORDER BY grading_run_id DESC LIMIT 1",
      [(await sheetOf("02")).answer_sheet_id],
    );
    expect(runs.rows[0]).toEqual({ status: "discarded", error_code: "AI_CANCELLED" });
  });

  it("skips the remaining pages once every question has an answer", async () => {
    const res = await upload(`/api/exams/${examId}/answer-sheets/upload`, `${CODE}_02.pdf`, textPdf(["a", "", ""]), {
      replace: "true",
    });
    expect(res.status).toBe(201);
    // Page 1 ends with a written answer that could go on, so page 2 is read; page 3 is skipped.
    PAGES["02"] = [
      [
        { number: 1, text: "B" },
        { number: 2, text: "sql" },
        { number: 3, text: "Normalisasi" },
      ],
      [],
      [{ number: 0, text: "never read" }],
    ];
    await send("post", `/api/exams/${examId}/grading`, { sheet_ids: [(await sheetOf("02")).answer_sheet_id] });
    const before = requests.length;
    await gradeNext("02");
    const ocrCalls = requests.slice(before).filter((req) => req.images?.length).length;
    expect(ocrCalls).toBe(2);
    expect((await sheetOf("02")).grading_status).toBe("graded");
    const progress = (await get(`/api/exams/${examId}/grading`)).body.data.progress as { student_id: string; message: string }[];
    expect(progress[0]).toMatchObject({ student_id: "02", tone: "success" });
    expect(progress.some((entry) => entry.message.includes("dilewati"))).toBe(true);
  });

  it("fails a sheet on which no answer at all was read instead of scoring it 0", async () => {
    PAGES["02"] = [[], [], []];
    const sheetId = (await sheetOf("02")).answer_sheet_id;
    await send("post", `/api/exams/${examId}/grading`, { sheet_ids: [sheetId] });
    await gradeNext("02");
    expect(await sheetOf("02")).toMatchObject({ grading_status: "failed", grading_error: "NO_ANSWERS_FOUND" });
    delete PAGES["02"];
    // Back to graded for the tests that follow.
    await send("post", `/api/exams/${examId}/grading`, { sheet_ids: [sheetId] });
    await gradeNext("02");
    expect((await sheetOf("02")).grading_status).toBe("graded");
  });

  it("refuses when nothing is left to grade", async () => {
    const res = await send("post", `/api/exams/${examId}/grading`, {});
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("NOTHING_TO_GRADE");
  });

  it("queues uploaded sheets at once, accepts <NIM>.pdf and flags answers that need review", async () => {
    const before = notified;
    const res = await upload(`/api/exams/${examId}/answer-sheets/upload`, "04.pdf", textPdf(["NIM 04"]));
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ uploaded: [{ student_id: "04" }], grading_queued: 1 });
    expect(notified).toBe(before + 1);
    expect((await sheetOf("04")).grading_status).toBe("queued");

    PAGES["04"] = [
      [
        { number: 1, text: "B", confidence: 0.95 },
        { number: 2, text: "sqll", confidence: 0.4 },
        { number: 3, text: null, confidence: null as unknown as number },
      ],
    ];
    await gradeNext("04");
    delete PAGES["04"];
    const sheet = await sheetOf("04");
    const detail = await get(`/api/answer-sheets/${sheet.answer_sheet_id}`);
    const answers = detail.body.data.answers as Record<string, unknown>[];
    expect(answers.map((a) => [a.ocr_confidence, a.needs_review])).toEqual([
      [0.95, false],
      [0.4, true],
      [null, true],
    ]);

    // "Konfirmasi semua": the lecturer checked the texts; nothing needs review any more, scores stay.
    const confirmed = await send("post", `/api/answer-sheets/${sheet.answer_sheet_id}/answers/confirm`);
    expect(confirmed.status).toBe(200);
    expect(confirmed.body.data.score).toBe(detail.body.data.score);
    for (const answer of confirmed.body.data.answers as Record<string, unknown>[]) {
      expect(answer).toMatchObject({ needs_review: false, confirmed_at: expect.any(String) });
    }
    expect((await send("post", `/api/answer-sheets/${sheet.answer_sheet_id}/answers/confirm`, undefined, SITI)).status).toBe(404);
  });

  it("verifies several sheets at once, all or nothing", async () => {
    const s02 = (await sheetOf("02")).answer_sheet_id;
    const s04 = (await sheetOf("04")).answer_sheet_id;
    const path = `/api/exams/${examId}/answer-sheets/verify`;

    const refused = await send("post", path, { sheet_ids: [s04, 999_999] });
    expect(refused.status).toBe(409);
    expect(refused.body.error).toMatchObject({
      code: "SHEETS_NOT_VERIFIABLE",
      details: [{ answer_sheet_id: 999_999, reason: "ANSWER_SHEET_NOT_FOUND" }],
    });
    expect((await sheetOf("04")).verification_status).toBe("pending");

    expect((await send("post", path, { sheet_ids: [] })).status).toBe(400);
    expect((await send("post", path, { sheet_ids: [s04] }, SITI)).status).toBe(404);

    const ok = await send("post", path, { sheet_ids: [s02, s04] });
    expect(ok.status).toBe(200);
    expect(ok.body.data.verified).toEqual([s02, s04]);
    expect((await sheetOf("02")).verification_status).toBe("verified");
    expect((await sheetOf("04")).verification_status).toBe("verified");
  });

  it("exports the results as an Excel workbook with points per question", async () => {
    const res = await get(`/api/exams/${examId}/answer-sheets/export.xlsx`)
      .buffer(true)
      .parse((response, done) => {
        const chunks: Buffer[] = [];
        response.on("data", (chunk: Buffer) => chunks.push(chunk));
        response.on("end", () => done(null, Buffer.concat(chunks)));
      });
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toContain("spreadsheetml");
    const { default: ExcelJS } = await import("exceljs");
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(new Uint8Array(res.body as Buffer).buffer);
    const sheet = workbook.getWorksheet("Rekap Nilai")!;
    const header = (sheet.getRow(4).values as unknown[]).slice(1);
    expect(header).toEqual([
      "No",
      "NIM",
      "Nama",
      "Soal 1 (1)",
      "Soal 2 (1)",
      "Soal 3 (2)",
      "Pilihan Ganda (1)",
      "Isian (1)",
      "Uraian (2)",
      "Total (4)",
      "Nilai (0-100)",
      "Status",
    ]);
    // Row of 01: Q1 lecturer 0, Q2 1, Q3 0.5 × 2.
    const row01 = (sheet.getRow(5).values as unknown[]).slice(1);
    expect(row01.slice(1, 10)).toEqual(["01", expect.any(String), 0, 1, 1, 0, 1, 1, 2]);
    expect((await get(`/api/exams/${examId}/answer-sheets/export.xlsx`, SITI)).status).toBe(404);
  });

  it("reads questions and answer keys from the question paper for review, then imports them", async () => {
    const exam = await send("post", "/api/exams", {
      exam_name: "Ujian ekstrak",
      exam_date: "2026-12-11",
      exam_code: "ekstrak2026",
      question_types: ["multiple_choice", "essay"],
    });
    const id = exam.body.data.exam_id;
    const missing = await send("post", `/api/exams/${id}/answer-key/extract`);
    expect([missing.status, missing.body.error.code]).toEqual([409, "QUESTION_PAPER_MISSING"]);

    const paper = await request(app)
      .put(`/api/exams/${id}/question-paper`)
      .set("Origin", ORIGIN)
      .set("Cookie", cookies[BUDI]!)
      .attach("file", textPdf(["Soal ujian"]), { filename: "soal.pdf", contentType: "application/pdf" });
    expect(paper.status).toBe(200);

    const extracted = await send("post", `/api/exams/${id}/answer-key/extract`);
    expect(extracted.status).toBe(200);
    // Short answer is not enabled for this exam, so question 3 is left out.
    expect(extracted.body.data).toEqual({
      pages_read: 1,
      skipped_types: [3],
      rows: [
        { nomor: "1", tipe: "pilgan", pertanyaan: "Ibu kota Indonesia?\nA. Bandung\nB. Jakarta", kunci_jawaban: "B", bobot: "1", kata_kunci: "" },
        { nomor: "2", tipe: "uraian", pertanyaan: "Jelaskan normalisasi.", kunci_jawaban: "", bobot: "2", kata_kunci: "" },
      ],
    });

    // The lecturer still has to fill in the missing essay key: same row errors as the CSV import.
    const incomplete = await send("post", `/api/exams/${id}/answer-key/rows`, { rows: extracted.body.data.rows });
    expect(incomplete.status).toBe(422);
    expect(incomplete.body.error.details.errors).toEqual([
      expect.objectContaining({ row: 2, column: "kunci_jawaban", code: "MISSING_ANSWER" }),
    ]);
    const rows = extracted.body.data.rows.map((row: Record<string, string>) =>
      row.nomor === "2" ? { ...row, kunci_jawaban: "Mengurangi redundansi" } : row,
    );
    const saved = await send("post", `/api/exams/${id}/answer-key/rows`, { rows });
    expect(saved.status).toBe(201);
    expect(saved.body.data).toMatchObject({ question_count: 2, total_points: 3 });
    expect((await send("post", `/api/exams/${id}/answer-key/extract`, undefined, SITI)).status).toBe(404);
  });
});

describe.skipIf(!hasTestDatabase)("grading worker loop (integration)", () => {
  it("starts, picks up queued sheets when notified, and stops", async () => {
    const pool = await createSeededTestDatabase();
    try {
      const processed: string[] = [];
      const worker = new GradingWorker({
        db: pool,
        storage: new InMemoryStorage(),
        settings: {},
        pollIntervalMs: 60_000,
        log: (message) => processed.push(message),
      });
      // Seed sheet 3 has a placeholder file and no provider is active: it fails fast without calling a model.
      await pool.query(
        "UPDATE answer_sheets SET grading_status = 'processing', grading_started_at = now() - interval '1 minute' WHERE answer_sheet_id = 6",
      );
      worker.start();
      await pool.query(
        "UPDATE answer_sheets SET grading_status = 'queued', grading_requested_at = now() WHERE answer_sheet_id = 3",
      );
      worker.notify();
      for (let i = 0; i < 50 && processed.filter((line) => line.startsWith("sheet")).length < 2; i += 1) {
        await new Promise((resolve) => setTimeout(resolve, 50));
        worker.notify();
      }
      await worker.stop();
      expect(processed[0]).toBe("1 interrupted sheet(s) queued again");
      const { rows } = await pool.query(
        "SELECT answer_sheet_id, grading_status, grading_error FROM answer_sheets WHERE answer_sheet_id IN (3, 6) ORDER BY 1",
      );
      expect(rows).toEqual([
        { answer_sheet_id: 3, grading_status: "failed", grading_error: "AI_PROVIDER_NOT_CONFIGURED" },
        { answer_sheet_id: 6, grading_status: "failed", grading_error: "AI_PROVIDER_NOT_CONFIGURED" },
      ]);
    } finally {
      await pool.end();
    }
  });
});
