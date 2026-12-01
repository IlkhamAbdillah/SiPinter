import { createWriteStream } from "node:fs";
import { mkdtemp, open, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import busboy from "busboy";
import type { Request } from "express";
import { HttpError } from "./http-error.js";

export type FileKind = "pdf" | "zip" | "other";

export type ReceivedUpload = {
  /** The uploaded file, written to a private temporary directory. */
  file: { path: string; originalName: string; size: number; kind: FileKind };
  /** Text fields sent alongside the file. Validate them with Zod before use. */
  fields: Record<string, string>;
  /** Temporary directory the caller may also use (e.g. to extract a ZIP). Removed by `cleanup`. */
  dir: string;
  cleanup: () => Promise<void>;
};

export const MB = 1024 * 1024;

export type UploadLimits = {
  maxPdfBytes: number;
  maxZipBytes: number;
  /** Most PDF files read from one ZIP. */
  maxZipEntries: number;
  /** Total extracted size of one ZIP (zip bomb guard). */
  maxZipTotalBytes: number;
  maxCsvBytes: number;
};

export const DEFAULT_UPLOAD_LIMITS: UploadLimits = {
  maxPdfBytes: 20 * MB,
  maxZipBytes: 100 * MB,
  maxZipEntries: 200,
  maxZipTotalBytes: 500 * MB,
  maxCsvBytes: 1 * MB,
};

export const fileTooLarge = (maxBytes: number) =>
  new HttpError(413, "FILE_TOO_LARGE", `File is larger than ${Math.round(maxBytes / MB)} MB`, { max_bytes: maxBytes });

/**
 * Streams the single multipart field `file` to disk (never buffering it in memory) and
 * collects the other text fields. The caller must always `await upload.cleanup()`.
 */
export async function receiveUpload(req: Request, maxBytes: number): Promise<ReceivedUpload> {
  if (!req.is("multipart/form-data")) {
    throw new HttpError(415, "UNSUPPORTED_MEDIA_TYPE", "Send the file as multipart/form-data");
  }

  const dir = await mkdtemp(path.join(tmpdir(), "sipinter-upload-"));
  const cleanup = () => rm(dir, { recursive: true, force: true });

  try {
    const received = await new Promise<Omit<ReceivedUpload, "dir" | "cleanup">>((resolve, reject) => {
      let parser: busboy.Busboy;
      try {
        parser = busboy({
          headers: req.headers,
          // Browsers send UTF-8 file names; the default (latin1) would garble them.
          defParamCharset: "utf8",
          limits: { files: 1, fileSize: maxBytes, fields: 10, fieldSize: 1024, parts: 12 },
        });
      } catch {
        reject(new HttpError(400, "BAD_REQUEST", "Malformed multipart request"));
        return;
      }

      const fields: Record<string, string> = {};
      let written: Promise<void> | undefined;
      let file: { path: string; originalName: string; size: number } | undefined;
      let truncated = false;
      let failed = false;
      const fail = (error: HttpError) => {
        if (failed) return;
        failed = true;
        req.unpipe(parser);
        req.resume(); // drain the rest so the client gets the response
        reject(error);
      };

      parser.on("file", (name, stream, info) => {
        if (name !== "file" || file) {
          stream.resume();
          return;
        }
        file = { path: path.join(dir, "upload"), originalName: cleanFilename(info.filename), size: 0 };
        const current = file;
        stream.on("data", (chunk: Buffer) => {
          current.size += chunk.length;
        });
        stream.on("limit", () => {
          truncated = true;
        });
        written = pipeline(stream, createWriteStream(current.path));
      });
      parser.on("field", (name, value) => {
        fields[name] = value;
      });
      parser.on("partsLimit", () => fail(new HttpError(400, "BAD_REQUEST", "Too many form fields")));
      parser.on("fieldsLimit", () => fail(new HttpError(400, "BAD_REQUEST", "Too many form fields")));
      parser.on("error", () => fail(new HttpError(400, "BAD_REQUEST", "Malformed multipart request")));
      parser.on("close", () => {
        if (failed) return;
        (written ?? Promise.resolve())
          .then(async () => {
            if (truncated) throw fileTooLarge(maxBytes);
            if (!file || file.size === 0) {
              throw new HttpError(400, "VALIDATION_ERROR", "Request validation failed", [
                { location: "body", path: "file", message: "A non-empty file is required" },
              ]);
            }
            resolve({ fields, file: { ...file, kind: await sniffKind(file.path) } });
          })
          .catch((error: unknown) =>
            fail(error instanceof HttpError ? error : new HttpError(400, "BAD_REQUEST", "Upload was interrupted")),
          );
      });
      req.on("aborted", () => fail(new HttpError(400, "BAD_REQUEST", "Upload was interrupted")));

      req.pipe(parser);
    });
    return { ...received, dir, cleanup };
  } catch (error) {
    await cleanup();
    throw error;
  }
}

/** Detects the real file type from its first bytes instead of trusting the name or Content-Type. */
export async function sniffKind(filePath: string): Promise<FileKind> {
  const handle = await open(filePath, "r");
  try {
    const head = Buffer.alloc(1024);
    const { bytesRead } = await handle.read(head, 0, head.length, 0);
    const bytes = head.subarray(0, bytesRead);
    // ZIP first: an uncompressed ZIP of PDFs also contains "%PDF-" in its first bytes.
    // Local file header, or the end-of-central-directory record of an empty archive.
    if (bytes.subarray(0, 4).equals(Buffer.from("PK\x03\x04", "latin1"))) return "zip";
    if (bytes.subarray(0, 4).equals(Buffer.from("PK\x05\x06", "latin1"))) return "zip";
    // PDF readers accept the header anywhere in the first 1 KB.
    if (bytes.includes("%PDF-")) return "pdf";
    return "other";
  } finally {
    await handle.close();
  }
}

/** The name as shown to users: no directories, no control characters, bounded length. */
export function cleanFilename(name: string | undefined): string {
  const base = (name ?? "").split(/[/\\]/).pop() ?? "";
  // eslint-disable-next-line no-control-regex
  const cleaned = base.normalize("NFC").replace(/[\u0000-\u001f\u007f]/g, "").trim();
  return cleaned.slice(0, 255) || "file";
}
