import { z } from "zod";
import { AI_PROVIDERS, CONNECTIVITY_TARGETS } from "./settings.types.js";

export const providerParamsSchema = z.object({
  provider: z.enum(AI_PROVIDERS),
});
export const connectivityParamsSchema = z.object({
  target: z.enum(CONNECTIVITY_TARGETS),
});

/** Empty strings mean "clear this field". */
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((value) => value || null)
    .nullable()
    .optional();

const baseUrlSchema = z
  .union([
    z.literal("").transform(() => null),
    z
      .url({ protocol: /^https?$/ })
      .max(500)
      // Never let the server be pointed at the cloud instance metadata service.
      .refine(
        (url) => !/^(169\.254\.|\[?fd00:ec2::254)/i.test(new URL(url).hostname),
        "Link-local addresses are not allowed",
      )
      // Stored without a trailing slash so paths can be appended.
      .transform((url) => url.replace(/\/+$/, "")),
  ])
  .nullable()
  .optional();

/** Omitted fields stay unchanged; `api_key: null` removes the stored key. */
export const updateProviderSchema = z
  .object({
    model: optionalText(200),
    base_url: baseUrlSchema,
    api_key: z.string().trim().min(1).max(1000).nullable().optional(),
  })
  .refine(
    (input) => Object.values(input).some((value) => value !== undefined),
    "Provide at least one field",
  );

/**
 * Test a provider / fetch its model list. Fields given here are used instead of the stored ones,
 * so the lecturer can try a base URL or key before saving it. Nothing is stored.
 */
export const testProviderSchema = z
  .object({
    model: optionalText(200),
    base_url: baseUrlSchema,
    api_key: z.string().trim().min(1).max(1000).optional(),
  })
  .default({});

export const activeProviderSchema = z.object({
  provider: z.enum(AI_PROVIDERS).nullable(),
});

export type UpdateProviderInput = z.infer<typeof updateProviderSchema>;
export type TestProviderInput = z.infer<typeof testProviderSchema>;
export type ActiveProviderInput = z.infer<typeof activeProviderSchema>;
