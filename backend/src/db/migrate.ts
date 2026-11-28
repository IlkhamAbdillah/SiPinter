import { createPool } from "../config/database.js";
import { parseEnv } from "../config/env.js";
import { runMigrations } from "./sql-runner.js";

// Migrations change the schema, so in production they run as the schema-owner role
// (MIGRATION_DATABASE_URL), while the API itself uses the least-privilege DATABASE_URL.
const pool = createPool(
  parseEnv({ ...process.env, DATABASE_URL: process.env.MIGRATION_DATABASE_URL ?? process.env.DATABASE_URL }),
);
try {
  const applied = await runMigrations(pool);
  console.log(applied.length > 0 ? `Applied migrations:\n  ${applied.join("\n  ")}` : "Database is up to date.");
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await pool.end();
}
