/**
 * Try the grading pipeline on one answer sheet without the database, S3 or the web app:
 * PDF → page images → OCR by the vision model → grading (code for multiple choice, model for
 * the rest) → sheet score. Uses the same modules as the background pipeline will.
 *
 *   npm run grading:try --prefix backend -- --pdf lembar.pdf --key kunci.csv [--out hasil/]
 *
 * The API key comes from OPENROUTER_API_KEY (backend/.env). It is never printed.
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";
import { HttpError } from "../lib/http-error.js";
import { PdfRenderError, renderPdfPages, type ImageFormat } from "../lib/pdf-render.js";
import { parseAnswerKeyCsv } from "../modules/answer-key/answer-key.csv.js";
import { addUsage, AiError, createOpenAiCompatibleModel, EMPTY_USAGE } from "../modules/grading/ai-client.js";
import { InvalidModelOutputError } from "../modules/grading/grading.schema.js";
import type { AiCallLog, AnswerGrade, GradingQuestion } from "../modules/grading/grading.types.js";
import type { ModelCallOptions } from "../modules/grading/model-json.js";
import { mergeOcrPages, ocrPage, type OcrPage } from "../modules/grading/ocr.js";
import { gradeAnswers, sheetScore } from "../modules/grading/scoring.js";
import { QUESTION_TYPES } from "../modules/questions/questions.types.js";

const DEFAULT_MODEL = "nvidia/nemotron-3.5-super-vl:free";
const DEFAULT_BASE_URL = "https://openrouter.ai/api/v1";

const TYPE_LABELS = { multiple_choice: "pilihan ganda", short_answer: "isian", essay: "uraian" } as const;

const USAGE = `Pakai: npm run grading:try --prefix backend -- --pdf <lembar.pdf> --key <kunci.csv> [opsi]

  --pdf <file>              Lembar jawaban (PDF hasil scan)
  --key <file>              Kunci jawaban, format CSV template ujian (nomor;tipe;pertanyaan;kunci_jawaban;bobot;kata_kunci)
  --model <id>              Model (default ${DEFAULT_MODEL})
  --base-url <url>          API OpenAI-compatible (default ${DEFAULT_BASE_URL})
  --dpi <n>                 Resolusi gambar halaman (default 150)
  --format jpeg|png         Format gambar (default jpeg)
  --max-pages <n>           Tolak PDF dengan halaman lebih banyak (default 20)
  --timeout <detik>         Batas waktu per panggilan model (default 180)
  --out <folder>            Simpan gambar halaman + result.json di folder ini
  --render-only             Hanya render PDF ke gambar, tanpa memanggil model
  --ocr-only                Hanya OCR, tanpa penilaian
  --no-json-schema          Jangan kirim response_format (untuk model yang tidak mendukung)
  --deny-data-collection    OpenRouter: hanya provider yang tidak menyimpan/melatih dengan data
  -h, --help`;

async function main(): Promise<number> {
  const { values } = parseArgs({
    options: {
      pdf: { type: "string" },
      key: { type: "string" },
      model: { type: "string", default: DEFAULT_MODEL },
      "base-url": { type: "string", default: DEFAULT_BASE_URL },
      dpi: { type: "string", default: "150" },
      format: { type: "string", default: "jpeg" },
      "max-pages": { type: "string", default: "20" },
      timeout: { type: "string", default: "180" },
      out: { type: "string" },
      "render-only": { type: "boolean", default: false },
      "ocr-only": { type: "boolean", default: false },
      "no-json-schema": { type: "boolean", default: false },
      "deny-data-collection": { type: "boolean", default: false },
      help: { type: "boolean", short: "h", default: false },
    },
  });
  if (values.help || !values.pdf || !values.key) {
    console.log(USAGE);
    return values.help ? 0 : 1;
  }

  const dpi = positiveInt(values.dpi, "--dpi");
  const maxPages = positiveInt(values["max-pages"], "--max-pages");
  const timeoutMs = positiveInt(values.timeout, "--timeout") * 1000;
  if (values.format !== "jpeg" && values.format !== "png") throw new UsageError("--format harus jpeg atau png");
  const format = values.format as ImageFormat;

  // npm runs scripts inside backend/; paths are relative to where the command was typed.
  const cwd = process.env.INIT_CWD ?? process.cwd();
  const pdfPath = path.resolve(cwd, values.pdf);
  const keyPath = path.resolve(cwd, values.key);
  const outDir = values.out ? path.resolve(cwd, values.out) : null;

  const baseUrl = values["base-url"];
  const apiKey = process.env.OPENROUTER_API_KEY?.trim() || null;
  const isOpenRouter = /openrouter\.ai/.test(baseUrl);
  if (isOpenRouter && !apiKey && !values["render-only"]) {
    throw new UsageError("OPENROUTER_API_KEY belum diisi di backend/.env");
  }

  const questions = loadQuestions(await readFile(keyPath));
  console.log(`Kunci jawaban: ${questions.length} soal (${countTypes(questions)})`);

  const renderStarted = performance.now();
  const pages = await renderPdfPages(await readFile(pdfPath), { dpi, maxPages, format });
  const renderMs = Math.round(performance.now() - renderStarted);
  console.log(
    `PDF: ${pages.length} halaman dirender dalam ${renderMs} ms (${pages
      .map((page) => `${page.width}×${page.height}, ${kb(page.data.length)}`)
      .join("; ")})`,
  );

  if (outDir) {
    await mkdir(outDir, { recursive: true });
    for (const page of pages) {
      await writeFile(path.join(outDir, `page-${page.pageNumber}.${format === "png" ? "png" : "jpg"}`), page.data);
    }
    console.log(`Gambar halaman disimpan di ${outDir}`);
  }
  if (values["render-only"]) return 0;

  const useJsonSchema = !values["no-json-schema"];
  const model = createOpenAiCompatibleModel({
    baseUrl,
    apiKey,
    model: values.model,
    ...(isOpenRouter && {
      headers: { "X-Title": "SiPinter grading:try" },
      extraBody: {
        usage: { include: true },
        provider: {
          // Only endpoints that honour response_format when it is sent.
          require_parameters: useJsonSchema,
          ...(values["deny-data-collection"] && { data_collection: "deny" }),
        },
      },
    }),
  });
  const callOptions: ModelCallOptions = { useJsonSchema, timeoutMs };
  const log: AiCallLog[] = [];

  console.log(`\nModel: ${values.model} via ${baseUrl}`);
  if (isOpenRouter && values.model.endsWith(":free") && !values["deny-data-collection"]) {
    console.log("Catatan: model :free bisa menyimpan/memakai data untuk pelatihan. Pakai lembar contoh, bukan data mahasiswa asli tanpa izin.");
  }

  const ocrPages: OcrPage[] = [];
  for (const page of pages) {
    process.stdout.write(`OCR halaman ${page.pageNumber}/${pages.length}... `);
    const result = await ocrPage(model, { mime: page.mime, data: page.data }, page.pageNumber, pages.length, questions, callOptions, log);
    ocrPages.push(result);
    const last = log.at(-1)!;
    console.log(`${result.answers.length} jawaban, ${seconds(last.durationMs)}${last.attempts > 1 ? ` (percobaan ${last.attempts})` : ""}`);
  }
  const merged = mergeOcrPages(ocrPages, questions);
  for (const conflict of merged.conflicts) {
    console.log(`Peringatan: soal ${conflict.number} terbaca di halaman ${conflict.pages.join(", ")}; dipakai halaman ${conflict.pages[0]}`);
  }
  if (merged.unknownNumbers.length > 0) {
    console.log(`Peringatan: model melaporkan nomor yang tidak ada di kunci: ${merged.unknownNumbers.join(", ")}`);
  }

  let grades: AnswerGrade[] | null = null;
  if (!values["ocr-only"]) {
    process.stdout.write("Menilai... ");
    const before = log.length;
    grades = await gradeAnswers(model, questions, merged.answers, callOptions, log);
    const calls = log.length - before;
    console.log(calls === 0 ? "tanpa panggilan model" : `${calls} panggilan model`);
  }

  printResults(questions, merged.answers, grades);
  const score = grades ? sheetScore(questions, grades) : null;
  if (score !== null) console.log(`\nNILAI AKHIR: ${score.toFixed(2)} / 100`);
  printUsage(log, renderMs);

  if (outDir) {
    const result = {
      model: values.model,
      base_url: baseUrl,
      options: { dpi, format, use_json_schema: useJsonSchema },
      pages: ocrPages,
      answers: Object.fromEntries(merged.answers),
      conflicts: merged.conflicts,
      unknown_numbers: merged.unknownNumbers,
      grades,
      score,
      calls: log,
    };
    await writeFile(path.join(outDir, "result.json"), `${JSON.stringify(result, null, 2)}\n`);
    console.log(`Hasil lengkap: ${path.join(outDir, "result.json")}`);
  }
  return 0;
}

function loadQuestions(csv: Buffer): GradingQuestion[] {
  return parseAnswerKeyCsv(csv, QUESTION_TYPES).map((row) => ({
    number: row.question_number,
    type: row.question_type,
    text: row.question_text,
    correctAnswer: row.correct_answer,
    keywords: row.keywords,
    points: row.points,
  }));
}

function printResults(questions: GradingQuestion[], answers: Map<number, string | null>, grades: AnswerGrade[] | null) {
  const byNumber = new Map(grades?.map((grade) => [grade.number, grade]));
  console.log("");
  for (const question of questions) {
    const answer = answers.get(question.number) ?? null;
    console.log(`No ${question.number} · ${TYPE_LABELS[question.type]} · bobot ${question.points}`);
    console.log(`  Jawaban : ${answer === null ? "(kosong)" : indent(answer)}`);
    console.log(`  Kunci   : ${indent(question.correctAnswer)}`);
    const grade = byNumber.get(question.number);
    if (grade) {
      const similarity = grade.similarity === null ? "" : ` · similarity ${grade.similarity.toFixed(2)}`;
      console.log(
        `  Skor    : ${grade.score.toFixed(2)} (${(grade.score * question.points).toFixed(2)}/${question.points} poin)${similarity} · ${grade.source === "ai" ? "AI" : "kode"}`,
      );
      console.log(`  Alasan  : ${indent(grade.note ?? "-")}`);
    }
  }
}

function printUsage(log: AiCallLog[], renderMs: number) {
  const usage = log.reduce((total, call) => addUsage(total, call.usage), EMPTY_USAGE);
  const modelMs = log.reduce((total, call) => total + call.durationMs, 0);
  const models = [...new Set(log.map((call) => call.model).filter(Boolean))];
  console.log(
    `\nPanggilan model: ${log.length} · token ${usage.promptTokens} masuk / ${usage.completionTokens} keluar · biaya ${
      usage.cost === null ? "tidak dilaporkan" : `US$${usage.cost.toFixed(6)}`
    }`,
  );
  console.log(`Waktu: render ${seconds(renderMs)} · model ${seconds(modelMs)}${models.length > 0 ? ` · dijawab oleh ${models.join(", ")}` : ""}`);
}

class UsageError extends Error {}

function positiveInt(value: string | undefined, flag: string): number {
  const number = Number(value);
  if (!Number.isInteger(number) || number <= 0) throw new UsageError(`${flag} harus bilangan bulat positif`);
  return number;
}

function countTypes(questions: GradingQuestion[]): string {
  const counts = new Map<string, number>();
  for (const question of questions) counts.set(TYPE_LABELS[question.type], (counts.get(TYPE_LABELS[question.type]) ?? 0) + 1);
  return [...counts].map(([label, count]) => `${count} ${label}`).join(", ");
}

const indent = (text: string) => text.replace(/\n/g, "\n            ");
const kb = (bytes: number) => `${Math.round(bytes / 1024)} KB`;
const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;

const HINTS: Partial<Record<string, string>> = {
  AI_AUTH_REJECTED: "Periksa OPENROUTER_API_KEY di backend/.env.",
  AI_INSUFFICIENT_CREDITS: "Kredit OpenRouter habis atau batas kredit API key tercapai.",
  AI_RATE_LIMITED: "Model :free punya batas request per menit/hari. Tunggu sebentar lalu coba lagi.",
  AI_DATA_POLICY_BLOCKED:
    "Tidak ada provider model ini yang cocok dengan pengaturan privasi. Model :free biasanya butuh izin di https://openrouter.ai/settings/privacy, atau jalankan tanpa --deny-data-collection.",
  AI_MODEL_NOT_FOUND: "Periksa ID model di https://openrouter.ai/models.",
  AI_INVALID_OUTPUT: "Model tidak mengembalikan JSON yang benar dua kali. Coba lagi, atau coba --no-json-schema.",
  AI_TIMEOUT: "Naikkan --timeout atau coba lagi.",
};

main().then(
  (code) => process.exit(code),
  (error: unknown) => {
    if (error instanceof UsageError) {
      console.error(`\n${error.message}\n\n${USAGE}`);
    } else if (error instanceof AiError || error instanceof PdfRenderError || error instanceof InvalidModelOutputError) {
      const status = error instanceof AiError && error.httpStatus ? ` (HTTP ${error.httpStatus})` : "";
      console.error(`\nGagal: ${error.code}${status}: ${error.message}`);
      const hint = HINTS[error.code];
      if (hint) console.error(hint);
    } else if (error instanceof HttpError) {
      console.error(`\nKunci jawaban tidak valid: ${error.code}: ${error.message}`);
      if (error.details) console.error(JSON.stringify(error.details, null, 2));
    } else if ((error as NodeJS.ErrnoException)?.code === "ENOENT") {
      console.error(`\nFile tidak ditemukan: ${(error as NodeJS.ErrnoException).path}`);
    } else {
      console.error(error);
    }
    process.exit(1);
  },
);
