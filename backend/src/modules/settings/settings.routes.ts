import { Router } from "express";
import type { Database } from "../../config/database.js";
import type { FileStorage } from "../../lib/storage.js";
import { requireAuth, requireRole } from "../../middlewares/auth.js";
import { validate } from "../../middlewares/validate.js";
import { checkConnectivity } from "./connectivity.service.js";
import {
  type ActiveProviderInput,
  activeProviderSchema,
  connectivityParamsSchema,
  providerParamsSchema,
  type TestProviderInput,
  testProviderSchema,
  type UpdateProviderInput,
  updateProviderSchema,
} from "./settings.schema.js";
import {
  activateProvider,
  getAiSettings,
  type SettingsDeps,
  testProvider,
  updateProvider,
} from "./settings.service.js";
import type { AiProvider, ConnectivityTarget } from "./settings.types.js";

/** Mounted at `/api/settings`: the admin-only developer settings (AI provider, connectivity test). */
export function settingsRoutes(
  db: Database,
  sessionCookie: string,
  storage: FileStorage,
  deps: SettingsDeps,
): Router {
  const router = Router();
  router.use(requireAuth(db, sessionCookie), requireRole("admin"));

  router.get("/ai", async (_req, res) => {
    res.json({ data: await getAiSettings(db, deps) });
  });

  // Before `/ai/:provider` so "active" is not read as a provider name.
  router.put(
    "/ai/active",
    validate({ body: activeProviderSchema }),
    async (_req, res) => {
      const { provider } = res.locals.validated!.body as ActiveProviderInput;
      res.json({
        data: await activateProvider(
          db,
          deps,
          provider,
          res.locals.user!.lecturer_id,
        ),
      });
    },
  );

  router.put(
    "/ai/:provider",
    validate({ params: providerParamsSchema, body: updateProviderSchema }),
    async (_req, res) => {
      const { provider } = res.locals.validated!.params as {
        provider: AiProvider;
      };
      const input = res.locals.validated!.body as UpdateProviderInput;
      res.json({
        data: await updateProvider(
          db,
          deps,
          provider,
          input,
          res.locals.user!.lecturer_id,
        ),
      });
    },
  );

  // Calls the provider (lists its models) with the stored settings, or with the body's unsaved
  // `base_url` / `api_key` / `model` instead. Stores nothing. Always 200; see `status`.
  router.post(
    "/ai/:provider/test",
    validate({ params: providerParamsSchema, body: testProviderSchema }),
    async (_req, res) => {
      const { provider } = res.locals.validated!.params as {
        provider: AiProvider;
      };
      const overrides = res.locals.validated!.body as TestProviderInput;
      res.json({ data: await testProvider(db, deps, provider, overrides) });
    },
  );

  // One step of the connectivity diagram. Always 200; see `status`.
  router.get(
    "/connectivity/:target",
    validate({ params: connectivityParamsSchema }),
    async (_req, res) => {
      const { target } = res.locals.validated!.params as {
        target: ConnectivityTarget;
      };
      res
        .set("Cache-Control", "no-store")
        .json({ data: await checkConnectivity(target, { db, storage, deps }) });
    },
  );

  return router;
}
