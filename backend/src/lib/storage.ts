import { createReadStream } from "node:fs";
import { readFile } from "node:fs/promises";
import {
  DeleteObjectsCommand,
  GetObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { HttpError } from "./http-error.js";

export type PresignOptions = {
  /** Seconds the URL stays valid. */
  expiresIn: number;
  /** Shown by the browser as the file name. */
  filename: string;
  contentType: string;
};

/**
 * Where uploaded files live. Keys are opaque paths like `exams/exam-3/answer-sheets/01/<uuid>.pdf`;
 * they are stored in the database but never sent to clients.
 */
export interface FileStorage {
  putFile(key: string, localPath: string, size: number, contentType: string): Promise<void>;
  deleteObjects(keys: string[]): Promise<void>;
  deletePrefix(prefix: string): Promise<void>;
  /** Reads a whole object into memory (answer-sheet PDFs for grading). Larger than `maxBytes` → OBJECT_TOO_LARGE. */
  getObject(key: string, maxBytes: number): Promise<Buffer>;
  /** A short-lived URL the browser can open directly. */
  presignGet(key: string, options: PresignOptions): Promise<string>;
  /**
   * Connectivity test: writes and deletes a tiny object, the same permissions uploads need
   * (no s3:ListBucket). Throws like the other methods when storage is unreachable.
   */
  check(): Promise<void>;
}

/** Key of the object written by `check()`. */
// Inside `exams/`: the EC2 role (SiPinterEC2S3Role) may only write below that prefix.
export const CONNECTIVITY_PROBE_KEY = "exams/_connectivity/probe.txt";

export const storageUnavailable = () =>
  new HttpError(502, "STORAGE_UNAVAILABLE", "File storage is unavailable, please try again later");

export const objectTooLarge = () => new HttpError(422, "OBJECT_TOO_LARGE", "The stored file is too large to process");

export type S3StorageOptions = {
  bucket: string;
  region: string;
  /** Local S3-compatible server only. */
  endpoint?: string;
  forcePathStyle?: boolean;
};

export class S3Storage implements FileStorage {
  private readonly client: S3Client;
  private readonly bucket: string;

  constructor({ bucket, region, endpoint, forcePathStyle = false }: S3StorageOptions) {
    this.bucket = bucket;
    // Credentials come from the default provider chain (EC2 instance role in production).
    this.client = new S3Client({ region, endpoint, forcePathStyle });
  }

  async putFile(key: string, localPath: string, size: number, contentType: string): Promise<void> {
    await this.call("put", () =>
      this.client.send(
        new PutObjectCommand({
          Bucket: this.bucket,
          Key: key,
          Body: createReadStream(localPath),
          ContentLength: size,
          ContentType: contentType,
        }),
      ),
    );
  }

  async getObject(key: string, maxBytes: number): Promise<Buffer> {
    const response = await this.call("get", () => this.client.send(new GetObjectCommand({ Bucket: this.bucket, Key: key })));
    if ((response.ContentLength ?? 0) > maxBytes) {
      response.Body?.transformToWebStream().cancel().catch(() => {});
      throw objectTooLarge();
    }
    const body = await this.call("get", async () => Buffer.from((await response.Body?.transformToByteArray()) ?? []));
    if (body.length > maxBytes) throw objectTooLarge();
    return body;
  }

  async check(): Promise<void> {
    await this.call("put", () =>
      this.client.send(
        new PutObjectCommand({
          Bucket: this.bucket,
          Key: CONNECTIVITY_PROBE_KEY,
          Body: `sipinter connectivity check ${new Date().toISOString()}`,
          ContentType: "text/plain",
        }),
      ),
    );
    await this.deleteObjects([CONNECTIVITY_PROBE_KEY]);
  }

  async deleteObjects(keys: string[]): Promise<void> {
    for (let start = 0; start < keys.length; start += 1000) {
      const batch = keys.slice(start, start + 1000);
      const result = await this.call("delete", () =>
        this.client.send(
          new DeleteObjectsCommand({
            Bucket: this.bucket,
            Delete: { Objects: batch.map((Key) => ({ Key })), Quiet: true },
          }),
        ),
      );
      if (result.Errors && result.Errors.length > 0) {
        console.error(`[storage] could not delete ${result.Errors.length} object(s):`, result.Errors[0]?.Code);
        throw storageUnavailable();
      }
    }
  }

  async deletePrefix(prefix: string): Promise<void> {
    let token: string | undefined;
    do {
      const page = await this.call("list", () =>
        this.client.send(new ListObjectsV2Command({ Bucket: this.bucket, Prefix: prefix, ContinuationToken: token })),
      );
      const keys = (page.Contents ?? []).flatMap((object) => (object.Key ? [object.Key] : []));
      if (keys.length > 0) await this.deleteObjects(keys);
      token = page.IsTruncated ? page.NextContinuationToken : undefined;
    } while (token);
  }

  async presignGet(key: string, { expiresIn, filename, contentType }: PresignOptions): Promise<string> {
    return this.call("presign", () =>
      getSignedUrl(
        this.client,
        new GetObjectCommand({
          Bucket: this.bucket,
          Key: key,
          ResponseContentType: contentType,
          ResponseContentDisposition: contentDisposition("inline", filename),
        }),
        { expiresIn },
      ),
    );
  }

  /** Logs the SDK error server-side and turns it into a safe 502 for the client. */
  private async call<T>(operation: string, work: () => Promise<T>): Promise<T> {
    try {
      return await work();
    } catch (error) {
      const name = error instanceof Error ? error.name : "UnknownError";
      console.error(`[storage] S3 ${operation} failed: ${name}`);
      throw storageUnavailable();
    }
  }
}

/** Used when S3_BUCKET is not set (local development without the S3 mock). */
export class UnconfiguredStorage implements FileStorage {
  private fail(): never {
    throw new HttpError(503, "STORAGE_NOT_CONFIGURED", "File storage is not configured on this server");
  }
  async putFile(): Promise<void> {
    this.fail();
  }
  async deleteObjects(keys: string[]): Promise<void> {
    // Nothing can have been stored, so there is nothing to delete.
    if (keys.length > 0) console.warn(`[storage] not configured; skipped deleting ${keys.length} object(s)`);
  }
  async deletePrefix(): Promise<void> {}
  async getObject(): Promise<Buffer> {
    this.fail();
  }
  async presignGet(): Promise<string> {
    this.fail();
  }
  async check(): Promise<void> {
    this.fail();
  }
}

/** Test double that keeps objects in memory. */
export class InMemoryStorage implements FileStorage {
  readonly objects = new Map<string, { body: Buffer; contentType: string }>();
  /** Set to make the next calls fail like an S3 outage. */
  failing = false;

  async putFile(key: string, localPath: string, _size: number, contentType: string): Promise<void> {
    this.failIfFailing();
    this.objects.set(key, { body: await readFile(localPath), contentType });
  }
  async deleteObjects(keys: string[]): Promise<void> {
    this.failIfFailing();
    for (const key of keys) this.objects.delete(key);
  }
  async deletePrefix(prefix: string): Promise<void> {
    this.failIfFailing();
    for (const key of [...this.objects.keys()]) if (key.startsWith(prefix)) this.objects.delete(key);
  }
  async getObject(key: string, maxBytes: number): Promise<Buffer> {
    this.failIfFailing();
    const object = this.objects.get(key);
    if (!object) throw storageUnavailable();
    if (object.body.length > maxBytes) throw objectTooLarge();
    return object.body;
  }
  async presignGet(key: string, { expiresIn }: PresignOptions): Promise<string> {
    this.failIfFailing();
    return `https://storage.test/${key}?expires=${expiresIn}`;
  }
  async check(): Promise<void> {
    this.failIfFailing();
  }
  private failIfFailing(): void {
    if (this.failing) throw storageUnavailable();
  }
}

/** Deletes without failing the request; a leftover object is only logged. */
export async function deleteQuietly(storage: FileStorage, keys: (string | null | undefined)[]): Promise<void> {
  const present = keys.filter((key): key is string => Boolean(key));
  if (present.length === 0) return;
  try {
    await storage.deleteObjects(present);
  } catch {
    console.error(`[storage] left ${present.length} orphaned object(s) behind`);
  }
}

/** RFC 6266 header value that survives non-ASCII names. */
export function contentDisposition(type: "inline" | "attachment", filename: string): string {
  const ascii = filename.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
  const encoded = encodeURIComponent(filename).replace(
    /['()*]/g,
    (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  return `${type}; filename="${ascii}"; filename*=UTF-8''${encoded}`;
}
