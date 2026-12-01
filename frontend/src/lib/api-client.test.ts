import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, apiClient, apiUpload } from "./api-client";

function mockFetch(response: Response | Error) {
  const fn = vi.fn(() => (response instanceof Error ? Promise.reject(response) : Promise.resolve(response)));
  vi.stubGlobal("fetch", fn);
  return fn;
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("apiClient", () => {
  it("unwraps { data } and calls API_INTERNAL_URL when running on the server", async () => {
    vi.stubEnv("API_INTERNAL_URL", "http://api:4000");
    const fetchMock = mockFetch(json({ data: { status: "ok" } }));

    await expect(apiClient.get("/api/health")).resolves.toEqual({ status: "ok" });
    expect(fetchMock).toHaveBeenCalledWith("http://api:4000/api/health", expect.objectContaining({ method: "GET" }));
  });

  it("sends JSON bodies", async () => {
    const fetchMock = mockFetch(json({ data: { id: 1 } }, 201));
    await apiClient.post("/api/exams", { exam_name: "Basis Data" });

    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(init.body).toBe('{"exam_name":"Basis Data"}');
    expect(init.headers).toMatchObject({ "Content-Type": "application/json" });
  });

  it("throws ApiError with the server's error code and message", async () => {
    mockFetch(json({ error: { code: "VALIDATION_ERROR", message: "Request validation failed", details: [] } }, 400));
    await expect(apiClient.get("/api/exams")).rejects.toMatchObject({
      name: "ApiError",
      status: 400,
      code: "VALIDATION_ERROR",
      message: "Request validation failed",
    });
  });

  it("falls back to a generic error for non-JSON failures", async () => {
    mockFetch(new Response("<html>Bad Gateway</html>", { status: 502 }));
    await expect(apiClient.get("/api/exams")).rejects.toMatchObject({ status: 502, code: "UNKNOWN_ERROR" });
  });

  it("reports network failures as ApiError", async () => {
    mockFetch(new TypeError("fetch failed"));
    const error = await apiClient.get("/api/exams").catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 0, code: "NETWORK_ERROR" });
  });

  it("rejects paths outside /api/", async () => {
    await expect(apiClient.get("https://evil.example.com/steal")).rejects.toThrow(/must start with \/api\//);
  });
});

describe("apiUpload", () => {
  type Listener = (() => void) | null;
  class FakeXhr {
    static last: FakeXhr;
    status = 0;
    responseText = "";
    withCredentials = false;
    method = "";
    url = "";
    headers: Record<string, string> = {};
    body: FormData | null = null;
    upload: { onprogress: ((event: { lengthComputable: boolean; loaded: number; total: number }) => void) | null } = {
      onprogress: null,
    };
    onload: Listener = null;
    onerror: Listener = null;
    onabort: Listener = null;
    constructor() {
      FakeXhr.last = this;
    }
    open(method: string, url: string) {
      this.method = method;
      this.url = url;
    }
    setRequestHeader(name: string, value: string) {
      this.headers[name] = value;
    }
    send(body: FormData) {
      this.body = body;
    }
    abort() {
      this.onabort?.();
    }
    respond(status: number, body: string) {
      this.status = status;
      this.responseText = body;
      this.onload?.();
    }
  }

  it("sends the file and fields as multipart and reports progress", async () => {
    vi.stubGlobal("XMLHttpRequest", FakeXhr);
    const progress: number[] = [];
    const file = new File(["%PDF-1.4"], "uts_01.pdf", { type: "application/pdf" });
    const promise = apiUpload<{ ok: boolean }>("/api/exams/1/answer-sheets/upload", file, {
      fields: { replace: "true" },
      onProgress: (fraction) => progress.push(fraction),
    });

    const xhr = FakeXhr.last;
    expect([xhr.method, xhr.url, xhr.withCredentials]).toEqual(["POST", "/api/exams/1/answer-sheets/upload", true]);
    expect(xhr.body?.get("replace")).toBe("true");
    expect((xhr.body?.get("file") as File).name).toBe("uts_01.pdf");
    xhr.upload.onprogress?.({ lengthComputable: true, loaded: 5, total: 10 });
    xhr.respond(201, JSON.stringify({ data: { ok: true } }));

    await expect(promise).resolves.toEqual({ ok: true });
    expect(progress).toEqual([0.5]);
  });

  it("turns API and proxy errors into ApiError", async () => {
    vi.stubGlobal("XMLHttpRequest", FakeXhr);
    const file = new File(["x"], "x.zip");

    const apiFailure = apiUpload("/api/x", file);
    FakeXhr.last.respond(422, JSON.stringify({ error: { code: "INVALID_ZIP", message: "bad" } }));
    await expect(apiFailure).rejects.toMatchObject({ status: 422, code: "INVALID_ZIP" });

    // nginx rejects oversized bodies with an HTML page.
    const tooLarge = apiUpload("/api/x", file);
    FakeXhr.last.respond(413, "<html>413 Request Entity Too Large</html>");
    await expect(tooLarge).rejects.toMatchObject({ status: 413, code: "FILE_TOO_LARGE" });
  });
});
