import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { decryptSecret, encryptSecret } from "../src/lib/secret-box.js";

describe("secret box", () => {
  const key = randomBytes(32);

  it("round-trips and never stores the plaintext", () => {
    const sealed = encryptSecret(key, "sk-test-123", "row:a");
    expect(sealed).not.toContain("sk-test-123");
    expect(sealed).not.toBe(encryptSecret(key, "sk-test-123", "row:a"));
    expect(decryptSecret(key, sealed, "row:a")).toBe("sk-test-123");
  });

  it("rejects another key, another context, or a tampered value", () => {
    const sealed = encryptSecret(key, "sk-test-123", "row:a");
    expect(() => decryptSecret(randomBytes(32), sealed, "row:a")).toThrow();
    expect(() => decryptSecret(key, sealed, "row:b")).toThrow();
    const [v, iv, tag, ct] = sealed.split(":");
    const flipped = Buffer.from(ct!, "base64");
    flipped[0]! ^= 1;
    expect(() => decryptSecret(key, [v, iv, tag, flipped.toString("base64")].join(":"), "row:a")).toThrow();
  });
});
