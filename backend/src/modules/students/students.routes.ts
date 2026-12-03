import { Router } from "express";
import { z } from "zod";
import type { Database } from "../../config/database.js";
import { HttpError } from "../../lib/http-error.js";
import { isUniqueViolation } from "../../lib/pg-errors.js";
import { requireAuth, requireRole } from "../../middlewares/auth.js";
import { validate } from "../../middlewares/validate.js";

export type Student = {
  student_id: string;
  name: string;
  study_program: string | null;
  enrollment_year: number | null;
};

/** NIMs are kept as typed (compared as exact text) and must be usable in upload file names. */
export const createStudentSchema = z.object({
  student_id: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9]{1,30}$/, "NIM may only contain letters and digits (at most 30)"),
  name: z.string().trim().min(1).max(255),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .pipe(z.email().max(255))
    .nullish()
    .or(z.literal("").transform(() => null)),
  study_program: z.string().trim().max(100).nullish(),
  enrollment_year: z.number().int().min(1950).max(2100).nullish(),
});
export type CreateStudentInput = z.infer<typeof createStudentSchema>;

// Students are reference data for answer sheets. Lecturers read them (without email); admins add them.
export function studentsRoutes(db: Database, sessionCookie: string): Router {
  const router = Router();
  router.use(requireAuth(db, sessionCookie));

  router.get("/", async (_req, res) => {
    const { rows } = await db.query<Student>(
      "SELECT student_id, name, study_program, enrollment_year FROM students ORDER BY student_id",
    );
    res.json({ data: rows });
  });

  router.post("/", requireRole("admin"), validate({ body: createStudentSchema }), async (_req, res) => {
    const input = res.locals.validated!.body as CreateStudentInput;
    try {
      const { rows } = await db.query<Student>(
        `INSERT INTO students (student_id, name, email, study_program, enrollment_year)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING student_id, name, study_program, enrollment_year`,
        [input.student_id, input.name, input.email ?? null, input.study_program || null, input.enrollment_year ?? null],
      );
      res.status(201).json({ data: rows[0] });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new HttpError(409, "STUDENT_EXISTS", `A student with NIM ${input.student_id} already exists`);
      }
      throw error;
    }
  });

  return router;
}
