import { describe, expect, it } from "vitest";
import { probeProvider } from "../src/modules/settings/ai-providers.js";

const MODEL = "nvidia/nemotron-3.5-super-vl:free";

describe("OpenRouter connection test", () => {
  it("finds a model beyond the first 200 and returns a shortened list", async () => {
    const ids = [...Array.from({ length: 300 }, (_, index) => `other/model-${index}`), MODEL];
    const fetchImpl = (async (url: string | URL) =>
      String(url).includes("/models")
        ? Response.json({ data: ids.map((id) => ({ id, architecture: { input_modalities: ["text", "image"] } })) })
        : Response.json({ data: {} })) as typeof fetch;
    const result = await probeProvider(fetchImpl, "openrouter", {
      baseUrl: "https://openrouter.ai/api/v1",
      apiKey: "k",
      model: MODEL,
    });
    expect(result).toMatchObject({ status: "up", code: "OK" });
    expect(result.models).toHaveLength(200);
  });
});
