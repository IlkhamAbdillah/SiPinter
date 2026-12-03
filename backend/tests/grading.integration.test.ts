import { randomBytes } from "node:crypto";
import type pg from "pg";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { InMemoryStorage } from "../src/lib/storage.js";
import { failInterruptedJobs } from "../src/modules/grading/grading.repository.js";
import { GradingService } from "../src/modules/grading/grading.service.js";
import { makePdf } from "./helpers/pdf.js";
import { createSeededTestDatabase, hasTestDatabase } from "./helpers/test-database.js";

const ORIGIN = "http://localhost:3000";
const DEV_PASSWORD = "sipinter-dev";
const ADMIN = "andi.pratama@example.com";
const BUDI = "budi.santoso@example.com";
const SITI = "siti.rahmawati@example.com";

type PageAnswer = { question_number: number; text: string };
type Grade = { score: number; similarity: number; reasoning: string };
const GOOD: Grade = { score: 80, similarity: 90, reasoning: "Definisi benar, tetapi rumus tidak disebut." };

describe.skipIf(!hasTestDatabase)("automatic grading (integration)", () => {
  let pool: pg.Pool;
  let app: ReturnType<typeof createApp>;
  let grading: GradingService;
  let examId: number;
  const storage = new InMemoryStorage();
  const cookies: Record<string, string> = {};

  // The fake model: one entry per page, one grade for every written answer.
  let pages: PageAnswer[][] = [];
  let grade: Grade = GOOD;
  let down = false;
  let whileReading: (() => Promise<unknown>) | null = null;
  let prompts: { image: boolean; text: string }[] = [];

  const fakeFetch = (async (_url: string | URL, init?: RequestInit) => {
    if (down) throw new TypeError("fetch failed");
    const body = JSON.parse(String(init?.body)) as { messages: { content: { type: string; text?: string }[] }[] };
    const content = body.messages[1]!.content;
    const image = content[0]!.type === "image_url";
    prompts.push({ image, text: content.at(-1)!.text! });
    if (image && whileReading) {
      await whileReading();
      whileReading = null;
    }
    const reply = image ? { answers: pages.shift() ?? [{ question_number: 1, text: "B" }] } : grade;
    return Response.json({ choices: [{ message: { content: JSON.stringify(reply) } }] });
  }) as typeof fetch;

  beforeAll(async () => {
    pool = await createSeededTestDatabase();
    const settings = { encryptionKey: randomBytes(32), fetch: fakeFetch };
    grading = new GradingService(pool, storage, settings);
    app = createApp({ db: pool, corsOrigins: [], appOrigin: ORIGIN, storage, settings, grading });
    for (const email of [ADMIN, BUDI, SITI]) {
      const res = await request(app).post("/api/auth/login").set("Origin", ORIGIN).send({ email, password: DEV_PASSWORD });
      cookies[email] = (res.headers["set-cookie"] as unknown as string[])[0]!.split(";")[0]!;
    }
    const exam = await send("post", "/api/exams", {
      exam_name: "Ujian Fisika",
      exam_date: "2026-12-10",
      exam_code: "fisika2026",
      question_types: ["multiple_choice", "essay"],
    });
    examId = exam.body.data.exam_id;
  });

  beforeEach(() => {
    pages = [];
    grade = GOOD;
    down = false;
    whileReading = null;
    prompts = [];
  });

  afterAll(async () => {
    await grading?.idle();
    await pool?.end();
  });

  const send = (method: "post" | "put" | "patch", path: string, body: object = {}, as = BUDI) =>
    request(app)[method](path).set("Origin", ORIGIN).set("Cookie", cookies[as]!).send(body);
  const detail = async (sheetId: number) =>
    (await request(app).get(`/api/answer-sheets/${sheetId}`).set("Cookie", cookies[BUDI]!)).body.data;
  const upload = async (nim: string, texts = ["Halaman 1"], replace = false) => {
    const res = await request(app)
      .post(`/api/exams/${examId}/answer-sheets/upload`)
      .set("Origin", ORIGIN)
      .set("Cookie", cookies[BUDI]!)
      .field("replace", String(replace))
      .attach("file", makePdf(texts), `fisika2026_${nim}.pdf`);
    expect(res.status).toBe(201);
    return res.body.data.uploaded[0].answer_sheet_id as number;
  };

  it("needs answer keys and a usable provider before it queues anything", async () => {
    const sheetId = await upload("240001");
    expect((await send("post", `/api/answer-sheets/${sheetId}/grade`)).body.error.code).toBe("ANSWER_KEY_MISSING");

    const csv = await request(app)
      .post(`/api/exams/${examId}/answer-key`)
      .set("Origin", ORIGIN)
      .set("Cookie", cookies[BUDI]!)
      .attach(
        "file",
        Buffer.from(
          "nomor,tipe,pertanyaan,kunci_jawaban,kata_kunci,bobot\n" +
            "1,pilgan,Satuan energi?,B,,1\n" +
            "2,uraian,Apa itu energi kinetik?,Energi karena gerak,,3\n",
        ),
        "fisika2026.csv",
      );
    expect(csv.body).toMatchObject({ data: { question_count: 2 } });

    expect((await send("post", `/api/answer-sheets/${sheetId}/grade`)).body.error.code).toBe("AI_PROVIDER_NOT_READY");

    await send("put", "/api/settings/ai/anthropic", { model: "m", api_key: "k" }, ADMIN);
    await send("put", "/api/settings/ai/active", { provider: "anthropic" }, ADMIN);
    expect((await send("post", `/api/answer-sheets/${sheetId}/grade`)).body.error.code).toBe("AI_PROVIDER_UNSUPPORTED");

    await send("put", "/api/settings/ai/self_hosted", { model: "qwen2.5vl:7b", base_url: "http://gpu:11434/v1" }, ADMIN);
    const active = await send("put", "/api/settings/ai/active", { provider: "self_hosted" }, ADMIN);
    expect(active.status).toBe(200);
    expect(await detail(sheetId)).toMatchObject({ grading_status: "idle", score: null });
  });

  it("reads the pages, grades each answer and stores score and reasoning", async () => {
    const sheetId = await upload("240002", ["Halaman 1", "Halaman 2"]);
    pages = [
      [
        { question_number: 1, text: "b." },
        { question_number: 2, text: "Energi yang dimiliki" },
        { question_number: 99, text: "bukan soal" },
      ],
      [{ question_number: 0, text: "benda bergerak" }],
    ];
    const res = await send("post", `/api/answer-sheets/${sheetId}/grade`);
    expect(res.status).toBe(202);
    await grading.idle();

    const sheet = await detail(sheetId);
    // (1 x 1 + 0.8 x 3) / 4
    expect(sheet).toMatchObject({ grading_status: "idle", grading_error: null, score: 85 });
    expect(sheet.answers).toMatchObject([
      { student_answer_text: "B", score: 1, similarity: null, reasoning: "Jawaban B sesuai kunci." },
      { student_answer_text: "Energi yang dimiliki\nbenda bergerak", score: 0.8, similarity: 0.9, reasoning: GOOD.reasoning },
    ]);
    // Two pages plus one written answer; multiple choice never reaches the model.
    expect(prompts.map((prompt) => prompt.image)).toEqual([true, true, false]);
    expect(prompts[0]!.text).not.toContain("Energi karena gerak");
    expect(prompts[0]!.text).not.toContain("question_number 0");
    expect(prompts[1]!.text).toContain("question_number 0");
  });

  it("gives an unanswered question 0 without asking the model", async () => {
    const sheetId = await upload("240003");
    pages = [[{ question_number: 1, text: "A" }]];
    await send("post", `/api/answer-sheets/${sheetId}/grade`);
    await grading.idle();
    expect(await detail(sheetId)).toMatchObject({
      score: 0,
      answers: [{ score: 0 }, { score: 0, student_answer_text: null, reasoning: expect.stringContaining("Tidak ada jawaban") }],
    });
    expect(prompts).toHaveLength(1);
  });

  it("fails visibly instead of giving 0 when nothing could be read", async () => {
    const sheetId = await upload("240010");
    pages = [[]];
    await send("post", `/api/answer-sheets/${sheetId}/grade`);
    await grading.idle();
    expect(await detail(sheetId)).toMatchObject({ grading_status: "failed", grading_error: "NO_ANSWERS_FOUND", score: null });
  });

  it("records why grading failed and can be started again", async () => {
    const sheetId = await upload("240004");
    down = true;
    await send("post", `/api/answer-sheets/${sheetId}/grade`);
    await grading.idle();
    expect(await detail(sheetId)).toMatchObject({ grading_status: "failed", grading_error: "AI_UNREACHABLE", score: null });

    down = false;
    pages = [[{ question_number: 1, text: "B" }]];
    await send("post", `/api/answer-sheets/${sheetId}/grade`);
    await grading.idle();
    expect(await detail(sheetId)).toMatchObject({ grading_status: "idle", grading_error: null, score: 25 });
  });

  it("regrades the lecturer's corrected text instead of the OCR text", async () => {
    const sheetId = await upload("240005");
    pages = [[{ question_number: 1, text: "B" }, { question_number: 2, text: "enrgi posisi" }]];
    await send("post", `/api/answer-sheets/${sheetId}/grade`);
    await grading.idle();
    const essay = (await detail(sheetId)).answers[1].question_id;

    const corrected = await send("put", `/api/answer-sheets/${sheetId}/answers/${essay}`, { student_answer_text: "energi gerak" });
    expect(corrected.body.data.answers[1]).toMatchObject({ score: null, reasoning: null });

    pages = [[{ question_number: 1, text: "B" }, { question_number: 2, text: "enrgi posisi" }]];
    prompts = [];
    await send("post", `/api/answer-sheets/${sheetId}/grade`);
    await grading.idle();
    expect((await detail(sheetId)).answers[1]).toMatchObject({
      student_answer_text: "energi gerak",
      original_answer_text: "enrgi posisi",
      score: 0.8,
    });
    expect(prompts.at(-1)!.text).toContain("energi gerak");
  });

  it("does not overwrite a correction made while the model was working", async () => {
    const sheetId = await upload("240006");
    const essay = (await detail(sheetId)).answers[1].question_id;
    pages = [[{ question_number: 1, text: "B" }, { question_number: 2, text: "teks lama" }]];
    whileReading = () => send("put", `/api/answer-sheets/${sheetId}/answers/${essay}`, { student_answer_text: "teks dosen" });
    await send("post", `/api/answer-sheets/${sheetId}/grade`);
    await grading.idle();
    const sheet = await detail(sheetId);
    expect(sheet.answers[1]).toMatchObject({ student_answer_text: "teks dosen", score: null });
    expect(sheet).toMatchObject({ grading_status: "idle", score: null });
  });

  it("drops the result when the file was replaced meanwhile", async () => {
    const sheetId = await upload("240007");
    pages = [[{ question_number: 1, text: "B" }]];
    whileReading = () => upload("240007", ["Berkas baru"], true);
    await send("post", `/api/answer-sheets/${sheetId}/grade`);
    await grading.idle();
    expect(await detail(sheetId)).toMatchObject({ grading_status: "idle", score: null });
  });

  it("refuses a verified sheet, a running sheet and other lecturers", async () => {
    const sheetId = await upload("240008");
    expect((await send("post", `/api/answer-sheets/${sheetId}/grade`, {}, SITI)).status).toBe(404);
    expect((await send("post", `/api/exams/${examId}/answer-sheets/grade`, {}, SITI)).status).toBe(404);

    pages = [[{ question_number: 1, text: "B" }]];
    let second: request.Response | undefined;
    whileReading = async () => {
      second = await send("post", `/api/answer-sheets/${sheetId}/grade`);
    };
    await send("post", `/api/answer-sheets/${sheetId}/grade`);
    await grading.idle();
    expect(second!.body.error.code).toBe("GRADING_IN_PROGRESS");

    await send("patch", `/api/answer-sheets/${sheetId}`, { verification_status: "verified" });
    expect((await send("post", `/api/answer-sheets/${sheetId}/grade`)).body.error.code).toBe("ANSWER_SHEET_VERIFIED");
  });

  it("grades every ungraded sheet of an exam", async () => {
    const before = (await request(app).get(`/api/exams/${examId}/answer-sheets`).set("Cookie", cookies[BUDI]!)).body.data;
    const ungraded = before.filter((sheet: { score: number | null }) => sheet.score === null).length;
    expect(ungraded).toBeGreaterThan(1);

    const res = await send("post", `/api/exams/${examId}/answer-sheets/grade`);
    expect(res.status).toBe(202);
    expect(res.body.data).toEqual({ queued: ungraded });
    await grading.idle();

    const after = (await request(app).get(`/api/exams/${examId}/answer-sheets`).set("Cookie", cookies[BUDI]!)).body.data;
    expect(after.every((sheet: { score: number | null }) => sheet.score !== null)).toBe(true);
    expect((await send("post", `/api/exams/${examId}/answer-sheets/grade`)).body.data).toEqual({ queued: 0 });
  });

  it("marks jobs of a previous process as failed", async () => {
    const sheetId = await upload("240009");
    await pool.query("UPDATE answer_sheets SET grading_status = 'running' WHERE answer_sheet_id = $1", [sheetId]);
    expect(await failInterruptedJobs(pool)).toBe(1);
    expect(await detail(sheetId)).toMatchObject({ grading_status: "failed", grading_error: "INTERRUPTED" });
  });
});
