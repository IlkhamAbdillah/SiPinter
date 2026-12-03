import { z } from "zod";
import { idParamSchema } from "../../lib/schemas.js";

export const gradingParamsSchema = z.object({ examId: idParamSchema });

export const startGradingSchema = z
  .object({
    /** How many sheets to queue (by NIM); omitted = all that qualify. Small numbers are for a trial run. */
    limit: z.number().int().min(1).max(1000).optional(),
    /**
     * Exactly these sheets (picked by the lecturer). Picked sheets are graded even when they
     * already have a score; verified sheets and sheets without a PDF are skipped.
     */
    sheet_ids: z.array(z.number().int().positive()).min(1).max(1000).optional(),
    /** Also grade sheets that already have a score again (verified sheets never). */
    regrade: z.boolean().default(false),
  })
  .default({ regrade: false });

export type StartGradingInput = z.infer<typeof startGradingSchema>;
