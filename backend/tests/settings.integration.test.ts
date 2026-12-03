import { randomBytes } from "node:crypto";
import type pg from "pg";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { InMemoryStorage, UnconfiguredStorage } from "../src/lib/storage.js";
import {
  createSeededTestDatabase,
  hasTestDatabase,
} from "./helpers/test-database.js";

const ORIGIN = "http://localhost:3000";
const DEV_PASSWORD = "sipinter-dev";
const ADMIN = "andi.pratama@example.com";
const LECTURER = "budi.santoso@example.com";
const API_KEY = "sk-ant-test-secret-value";

type Call = { url: string; headers: Record<string, string> };

describe.skipIf(!hasTestDatabase)(
  "admin settings: AI provider and connectivity (integration)",
  () => {
    let pool: pg.Pool;
    const calls: Call[] = [];
    let upstream: { status: number; body: unknown } | "unreachable" = {
      status: 200,
      body: {},
    };
    const fakeFetch = (async (url: string | URL, init?: RequestInit) => {
      calls.push({
        url: String(url),
        headers: (init?.headers ?? {}) as Record<string, string>,
      });
      if (upstream === "unreachable") throw new TypeError("fetch failed");
      return new Response(JSON.stringify(upstream.body), {
        status: upstream.status,
      });
    }) as typeof fetch;

    const storage = new InMemoryStorage();
    let app: ReturnType<typeof createApp>;
    let noKeyApp: ReturnType<typeof createApp>;
    const cookies: Record<string, string> = {};

    beforeAll(async () => {
      pool = await createSeededTestDatabase();
      const options = { db: pool, corsOrigins: [], appOrigin: ORIGIN };
      app = createApp({
        ...options,
        storage,
        settings: { encryptionKey: randomBytes(32), fetch: fakeFetch },
      });
      noKeyApp = createApp({
        ...options,
        storage: new UnconfiguredStorage(),
        settings: { fetch: fakeFetch },
      });
      for (const email of [ADMIN, LECTURER]) {
        const res = await request(app)
          .post("/api/auth/login")
          .set("Origin", ORIGIN)
          .send({ email, password: DEV_PASSWORD });
        cookies[email] = (
          res.headers["set-cookie"] as unknown as string[]
        )[0]!.split(";")[0]!;
      }
    });

    afterAll(async () => {
      await pool?.end();
    });

    const get = (path: string, as = ADMIN, target = app) =>
      request(target).get(path).set("Cookie", cookies[as]!);
    const put = (path: string, body: object, as = ADMIN, target = app) =>
      request(target)
        .put(path)
        .set("Origin", ORIGIN)
        .set("Cookie", cookies[as]!)
        .send(body);
    const post = (path: string) =>
      request(app)
        .post(path)
        .set("Origin", ORIGIN)
        .set("Cookie", cookies[ADMIN]!)
        .send({});

    it("is for admins only", async () => {
      expect((await request(app).get("/api/settings/ai")).status).toBe(401);
      expect((await get("/api/settings/ai", LECTURER)).status).toBe(403);
      expect(
        (await get("/api/settings/connectivity/database", LECTURER)).status,
      ).toBe(403);
    });

    it("lists every provider, unconfigured at first", async () => {
      const res = await get("/api/settings/ai");
      expect(res.status).toBe(200);
      expect(res.body.data).toMatchObject({
        encryption_configured: true,
        active_provider: null,
      });
      expect(
        res.body.data.providers.map((p: { provider: string }) => p.provider),
      ).toEqual(["anthropic", "openai", "gemini", "self_hosted", "openrouter"]);
    });

    it("refuses to store an API key without an encryption key", async () => {
      const res = await put(
        "/api/settings/ai/anthropic",
        { api_key: API_KEY },
        ADMIN,
        noKeyApp,
      );
      expect(res.status).toBe(503);
      expect(res.body.error.code).toBe("SETTINGS_ENCRYPTION_NOT_CONFIGURED");
    });

    it("stores the API key encrypted and never returns it", async () => {
      const res = await put("/api/settings/ai/anthropic", {
        model: "claude-sonnet-5-5",
        api_key: API_KEY,
      });
      expect(res.status).toBe(200);
      expect(JSON.stringify(res.body)).not.toContain(API_KEY);
      expect(res.body.data.providers[0]).toMatchObject({
        provider: "anthropic",
        model: "claude-sonnet-5-5",
        has_api_key: true,
      });

      const { rows } = await pool.query(
        "SELECT api_key_encrypted FROM ai_provider_settings WHERE provider = 'anthropic'",
      );
      expect(rows[0].api_key_encrypted).toMatch(/^v1:/);
      expect(rows[0].api_key_encrypted).not.toContain(API_KEY);
    });

    it("validates input", async () => {
      expect(
        (await put("/api/settings/ai/unknown", { model: "x" })).status,
      ).toBe(400);
      expect((await put("/api/settings/ai/openai", {})).status).toBe(400);
      expect(
        (await put("/api/settings/ai/self_hosted", { base_url: "ftp://host" }))
          .status,
      ).toBe(400);
      expect(
        (
          await put("/api/settings/ai/self_hosted", {
            base_url: "http://169.254.169.254/latest",
          })
        ).status,
      ).toBe(400);
    });

    it("only activates a complete provider", async () => {
      const incomplete = await put("/api/settings/ai/active", {
        provider: "openai",
      });
      expect(incomplete.status).toBe(409);
      expect(incomplete.body.error).toMatchObject({
        code: "AI_PROVIDER_INCOMPLETE",
        details: { missing: ["model", "api_key"] },
      });

      const active = await put("/api/settings/ai/active", {
        provider: "anthropic",
      });
      expect(active.status).toBe(200);
      expect(active.body.data.active_provider).toBe("anthropic");

      // The active provider cannot lose what it needs.
      const removeKey = await put("/api/settings/ai/anthropic", {
        api_key: null,
      });
      expect(removeKey.status).toBe(409);
    });

    it("tests a provider by listing its models with the stored key", async () => {
      calls.length = 0;
      upstream = {
        status: 200,
        body: {
          data: [{ id: "claude-sonnet-5-5" }, { id: "claude-haiku-5-5" }],
        },
      };
      const ok = await post("/api/settings/ai/anthropic/test");
      expect(ok.body.data).toMatchObject({
        status: "up",
        code: "OK",
        models: ["claude-sonnet-5-5", "claude-haiku-5-5"],
      });
      expect(calls[0]).toMatchObject({
        url: "https://api.anthropic.com/v1/models?limit=1000",
        headers: { "x-api-key": API_KEY, "anthropic-version": "2023-06-01" },
      });

      upstream = { status: 200, body: { data: [{ id: "claude-haiku-5-5" }] } };
      expect(
        (await post("/api/settings/ai/anthropic/test")).body.data.code,
      ).toBe("MODEL_NOT_FOUND");

      upstream = {
        status: 401,
        body: { error: { message: `bad key ${API_KEY}` } },
      };
      const rejected = await post("/api/settings/ai/anthropic/test");
      expect(rejected.body.data).toMatchObject({
        status: "down",
        code: "AUTH_REJECTED",
        http_status: 401,
      });
      expect(JSON.stringify(rejected.body)).not.toContain(API_KEY);

      upstream = "unreachable";
      expect(
        (await post("/api/settings/ai/anthropic/test")).body.data.code,
      ).toBe("UNREACHABLE");

      expect(
        (await post("/api/settings/ai/gemini/test")).body.data,
      ).toMatchObject({ status: "not_configured", code: "INCOMPLETE" });
    });

    it("fetches models with unsaved settings without storing them", async () => {
      const postBody = (path: string, body: object) =>
        request(app)
          .post(path)
          .set("Origin", ORIGIN)
          .set("Cookie", cookies[ADMIN]!)
          .send(body);
      calls.length = 0;
      upstream = {
        status: 200,
        body: { data: [{ id: "qwen2.5" }, { id: "llama3" }] },
      };

      const res = await postBody("/api/settings/ai/self_hosted/test", {
        base_url: "http://gpu-box:8000/v1/",
      });
      expect(res.body.data).toMatchObject({
        status: "up",
        code: "OK",
        models: ["qwen2.5", "llama3"],
      });
      expect(calls[0]!.url).toBe("http://gpu-box:8000/v1/models");
      expect(
        (await get("/api/settings/ai")).body.data.providers[3].base_url,
      ).toBeNull();

      // An unsaved key is used instead of the stored one.
      calls.length = 0;
      await postBody("/api/settings/ai/openai/test", { api_key: "sk-unsaved" });
      expect(calls[0]!.headers).toMatchObject({
        Authorization: "Bearer sk-unsaved",
      });

      expect(
        (
          await postBody("/api/settings/ai/self_hosted/test", {
            base_url: "http://169.254.169.254",
          })
        ).status,
      ).toBe(400);
    });

    it("finds a self-hosted server's API when the base URL misses /v1", async () => {
      const postBody = (path: string, body: object) =>
        request(app)
          .post(path)
          .set("Origin", ORIGIN)
          .set("Cookie", cookies[ADMIN]!)
          .send(body);
      const tried: string[] = [];
      // Like Ollama: /models is 404, /v1/models lists the models.
      const ollamaApp = createApp({
        db: pool,
        corsOrigins: [],
        appOrigin: ORIGIN,
        settings: {
          fetch: (async (url: string | URL) => {
            tried.push(String(url));
            return String(url).endsWith("/v1/models")
              ? new Response(
                  JSON.stringify({ data: [{ id: "qwen3-vl:8b" }] }),
                  { status: 200 },
                )
              : new Response("404 page not found", { status: 404 });
          }) as typeof fetch,
        },
      });
      const res = await request(ollamaApp)
        .post("/api/settings/ai/self_hosted/test")
        .set("Origin", ORIGIN)
        .set("Cookie", cookies[ADMIN]!)
        .send({ base_url: "https://ai.example.com" });
      expect(res.body.data).toMatchObject({
        status: "up",
        models: ["qwen3-vl:8b"],
        resolved_base_url: "https://ai.example.com/v1",
      });
      expect(tried).toEqual([
        "https://ai.example.com/models",
        "https://ai.example.com/v1/models",
      ]);

      // Ollama's own /api/tags as a last resort.
      upstream = { status: 404, body: {} };
      calls.length = 0;
      await postBody("/api/settings/ai/self_hosted/test", {
        base_url: "https://ai.example.com/v1",
      });
      expect(calls.map((call) => call.url)).toEqual([
        "https://ai.example.com/v1/models",
        "https://ai.example.com/api/tags",
      ]);
    });

    it("tests a self-hosted provider without a key at its own URL", async () => {
      await put("/api/settings/ai/self_hosted", {
        model: "llama3",
        base_url: "http://ollama:11434/v1/",
      });
      calls.length = 0;
      upstream = { status: 200, body: { data: [{ id: "llama3" }] } };
      const res = await post("/api/settings/ai/self_hosted/test");
      expect(res.body.data.status).toBe("up");
      expect(calls[0]!.url).toBe("http://ollama:11434/v1/models");
      expect(calls[0]!.headers).not.toHaveProperty("Authorization");
    });

    it("checks each service of the connectivity diagram", async () => {
      expect(
        (await get("/api/settings/connectivity/database")).body.data,
      ).toMatchObject({ status: "up", code: "OK" });
      expect(
        (await get("/api/settings/connectivity/storage")).body.data.status,
      ).toBe("up");
      expect(storage.objects.size).toBe(0);
      expect(
        (await get("/api/settings/connectivity/storage", ADMIN, noKeyApp)).body
          .data.status,
      ).toBe("not_configured");

      storage.failing = true;
      expect(
        (await get("/api/settings/connectivity/storage")).body.data,
      ).toMatchObject({ status: "down", code: "UNREACHABLE" });
      storage.failing = false;

      expect((await get("/api/settings/connectivity/ai_service")).status).toBe(
        400,
      );

      upstream = { status: 200, body: { data: [{ id: "claude-sonnet-5-5" }] } };
      expect(
        (await get("/api/settings/connectivity/ai_provider")).body.data,
      ).toMatchObject({
        status: "up",
        provider: "anthropic",
        model: "claude-sonnet-5-5",
      });
      // The other app has no encryption key, so the stored key cannot be read.
      expect(
        (await get("/api/settings/connectivity/ai_provider", ADMIN, noKeyApp))
          .body.data.code,
      ).toBe("KEY_UNREADABLE");

      expect((await get("/api/settings/connectivity/nginx")).status).toBe(400);
    });

    it("deactivates the provider", async () => {
      const res = await put("/api/settings/ai/active", { provider: null });
      expect(res.body.data.active_provider).toBeNull();
      expect(
        (await get("/api/settings/connectivity/ai_provider")).body.data.status,
      ).toBe("not_configured");
    });
  },
);
