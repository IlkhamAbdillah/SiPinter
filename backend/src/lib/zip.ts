import { createWriteStream } from "node:fs";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import yauzl from "yauzl";
import { HttpError } from "./http-error.js";

export type ZipLimits = {
  /** Most PDF entries accepted in one archive. */
  maxEntries: number;
  /** Largest single extracted file. */
  maxEntryBytes: number;
  /** Total extracted bytes (zip bomb guard). */
  maxTotalBytes: number;
};

export type ExtractedEntry = { filename: string; path: string; size: number };
export type SkippedEntry = { filename: string; code: string; message: string };

const S_IFMT = 0o170000;
const S_IFLNK = 0o120000;

/**
 * Extracts the `.pdf` entries of a ZIP into `destDir`, one file at a time.
 * Entries that cannot be used are reported in `skipped`; a broken or oversized
 * archive fails the whole request. Folder names inside the archive are ignored.
 */
export async function extractPdfEntries(
  zipPath: string,
  destDir: string,
  limits: ZipLimits,
): Promise<{ files: ExtractedEntry[]; skipped: SkippedEntry[] }> {
  const files: ExtractedEntry[] = [];
  const skipped: SkippedEntry[] = [];
  let totalBytes = 0;

  let zip: yauzl.ZipFile;
  try {
    // yauzl rejects absolute paths and `..` in entry names, and checks that each entry's
    // real size matches the size declared in the archive (so the limits below can trust it).
    zip = await yauzl.openPromise(zipPath, { validateEntrySizes: true });
  } catch {
    throw invalidZip("The file is not a valid ZIP archive");
  }

  try {
    for await (const entry of zip.eachEntry()) {
      const fullName = entry.fileName;
      if (fullName.endsWith("/")) continue; // directory
      const filename = fullName.split("/").pop()!;
      // macOS resource forks and hidden files (.DS_Store, ._name.pdf) are noise, not answer sheets.
      if (fullName.startsWith("__MACOSX/") || fullName.includes("/__MACOSX/") || filename.startsWith(".")) continue;

      const skip = (code: string, message: string) => skipped.push({ filename, code, message });
      if (!filename.toLowerCase().endsWith(".pdf")) {
        skip("NOT_A_PDF", "Only PDF files are read from the ZIP");
        continue;
      }
      if (((entry.externalFileAttributes >>> 16) & S_IFMT) === S_IFLNK) {
        skip("INVALID_ENTRY", "Symbolic links are not allowed");
        continue;
      }
      if (entry.isEncrypted()) {
        skip("ENCRYPTED_ENTRY", "Password-protected files are not supported");
        continue;
      }
      if (!entry.canDecodeFileData()) {
        skip("INVALID_ENTRY", "Unsupported ZIP compression method");
        continue;
      }
      if (files.length >= limits.maxEntries) {
        throw invalidZip(`The ZIP contains more than ${limits.maxEntries} PDF files`, "ZIP_TOO_MANY_FILES");
      }
      if (entry.uncompressedSize > limits.maxEntryBytes) {
        skip("FILE_TOO_LARGE", `File is larger than ${Math.round(limits.maxEntryBytes / 1024 / 1024)} MB`);
        continue;
      }
      if (totalBytes + entry.uncompressedSize > limits.maxTotalBytes) {
        throw invalidZip("The ZIP is too large once extracted", "ZIP_TOO_LARGE");
      }
      totalBytes += entry.uncompressedSize;

      const target = path.join(destDir, `entry-${files.length + skipped.length}.pdf`);
      try {
        await pipeline(await zip.openReadStreamPromise(entry), createWriteStream(target));
      } catch {
        skip("INVALID_ENTRY", "The file inside the ZIP is corrupted");
        continue;
      }
      files.push({ filename, path: target, size: entry.uncompressedSize });
    }
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw invalidZip("The ZIP archive is corrupted or contains unsafe file names");
  } finally {
    zip.close();
  }

  return { files, skipped };
}

function invalidZip(message: string, code = "INVALID_ZIP"): HttpError {
  return new HttpError(422, code, message);
}
