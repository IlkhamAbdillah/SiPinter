"use client";

import { useState } from "react";

import { Button } from "@/components/layout/Button";
import { errorMessage } from "@/features/exams/messages";
import {
  Alert,
  Badge,
  Card,
  CardHeading,
  Code,
  FieldLabel,
  Hint,
  formatDateTime,
  inputClass,
  inputStyle,
} from "@/features/exams/components/ui";
import { ApiError, apiClient } from "@/lib/api-client";
import { extendedColor } from "@/utils/extendedColor";
import {
  AI_PROVIDERS,
  type AiProvider,
  type AiProviderSettings,
  type AiSettings,
  type ProbeResult,
  probeMessage,
  providerInfo,
} from "../types";

const missingLabels: Record<string, string> = {
  model: "model",
  api_key: "API key",
  base_url: "base URL",
};

function settingsError(error: unknown): string {
  if (error instanceof ApiError && error.code === "AI_PROVIDER_INCOMPLETE") {
    const missing =
      (error.details as { missing?: string[] } | undefined)?.missing ?? [];
    if (missing.length > 0)
      return `Lengkapi dulu: ${missing.map((field) => missingLabels[field] ?? field).join(", ")}.`;
  }
  return errorMessage(error);
}

/** Pick a provider, then configure it in a single card; one provider is the active one. */
export function AiProviderSettingsPanel({ initial }: { initial: AiSettings }) {
  const [settings, setSettings] = useState(initial);
  const [selected, setSelected] = useState<AiProvider>(
    initial.active_provider ?? AI_PROVIDERS[0],
  );
  const current = settings.providers.find(
    (provider) => provider.provider === selected,
  )!;

  return (
    <div className="space-y-4">
      {!settings.encryption_configured && (
        <Alert tone="warning">
          <Code>SETTINGS_ENCRYPTION_KEY</Code> belum diisi di server, jadi API
          key belum bisa disimpan. Tambahkan nilai dari{" "}
          <Code>openssl rand -base64 32</Code> ke env backend lalu restart API.
        </Alert>
      )}

      <Card labelledBy="provider-picker-heading">
        <CardHeading id="provider-picker-heading" title="Provider AI" />
        <div
          role="radiogroup"
          aria-labelledby="provider-picker-heading"
          className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-5"
        >
          {AI_PROVIDERS.map((provider) => {
            const checked = selected === provider;
            const active = settings.active_provider === provider;
            const model = settings.providers.find(
              (row) => row.provider === provider,
            )?.model;
            return (
              <label
                key={provider}
                className="flex cursor-pointer items-center justify-between gap-2 rounded-xl border px-3 py-2.5 font-inter-regular text-xs transition-colors"
                style={{
                  borderColor: checked
                    ? extendedColor.action.primary
                    : extendedColor.border.default,
                  backgroundColor: checked
                    ? extendedColor.surface.subtle
                    : extendedColor.surface.default,
                  color: extendedColor.text.primary,
                }}
              >
                <span className="flex min-w-0 items-center gap-2">
                  <input
                    type="radio"
                    name="ai-provider"
                    checked={checked}
                    onChange={() => setSelected(provider)}
                    style={{ accentColor: extendedColor.action.primary }}
                  />
                  <span className="min-w-0">
                    <span className="block">
                      {providerInfo[provider].label}
                    </span>
                    {model && (
                      <span
                        className="block truncate font-iosevka-charon-mono-bold text-[10px]"
                        style={{ color: extendedColor.text.secondary }}
                        title={model}
                      >
                        {model}
                      </span>
                    )}
                  </span>
                </span>
                {active && <Badge tone="success">Aktif</Badge>}
              </label>
            );
          })}
        </div>
      </Card>

      <ProviderCard
        // Remount when switching provider or after a save so the form starts from the stored values.
        key={`${current.provider}-${current.updated_at ?? ""}`}
        settings={current}
        encryptionConfigured={settings.encryption_configured}
        onSaved={setSettings}
      />
    </div>
  );
}

function ProviderCard({
  settings,
  encryptionConfigured,
  onSaved,
}: {
  settings: AiProviderSettings;
  encryptionConfigured: boolean;
  onSaved: (settings: AiSettings) => void;
}) {
  const info = providerInfo[settings.provider];
  const [model, setModel] = useState(settings.model ?? "");
  const [baseUrl, setBaseUrl] = useState(settings.base_url ?? "");
  const [apiKey, setApiKey] = useState("");
  const [busy, setBusy] = useState<
    null | "save" | "test" | "models" | "activate"
  >(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ProbeResult | null>(null);
  const [fetchedModels, setFetchedModels] = useState<string[] | null>(null);
  const [manualModel, setManualModel] = useState(false);

  const changed =
    model !== (settings.model ?? "") ||
    baseUrl !== (settings.base_url ?? "") ||
    apiKey !== "";
  const id = (field: string) => `${settings.provider}-${field}`;
  const showSelect =
    fetchedModels !== null && fetchedModels.length > 0 && !manualModel;

  async function call<T>(
    kind: NonNullable<typeof busy>,
    work: () => Promise<T>,
  ): Promise<T | undefined> {
    setError(null);
    setBusy(kind);
    try {
      return await work();
    } catch (caught) {
      setError(settingsError(caught));
      return undefined;
    } finally {
      setBusy(null);
    }
  }

  async function save(body: Record<string, unknown>) {
    const saved = await call("save", () =>
      apiClient.put<AiSettings>(`/api/settings/ai/${settings.provider}`, body),
    );
    if (saved) onSaved(saved);
  }

  function submit() {
    const body: Record<string, unknown> = {};
    if (model !== (settings.model ?? "")) body.model = model;
    if (baseUrl !== (settings.base_url ?? "")) body.base_url = baseUrl;
    if (apiKey.trim() !== "") body.api_key = apiKey;
    void save(body);
  }

  /** Sends what is in the form (even unsaved) so the result matches what the lecturer sees. */
  function probeBody() {
    return {
      model,
      base_url: baseUrl,
      ...(apiKey.trim() !== "" && { api_key: apiKey }),
    };
  }

  async function fetchModels() {
    const probe = await call("models", () =>
      apiClient.post<ProbeResult>(
        `/api/settings/ai/${settings.provider}/test`,
        probeBody(),
      ),
    );
    if (!probe) return;
    setResult(probe);
    if (probe.resolved_base_url) setBaseUrl(probe.resolved_base_url);
    if (probe.models) {
      setFetchedModels(probe.models);
      setManualModel(false);
    }
  }

  async function runTest() {
    const probe = await call("test", () =>
      apiClient.post<ProbeResult>(
        `/api/settings/ai/${settings.provider}/test`,
        probeBody(),
      ),
    );
    if (!probe) return;
    setResult(probe);
    if (probe.resolved_base_url) setBaseUrl(probe.resolved_base_url);
  }

  async function setActive(active: boolean) {
    const saved = await call("activate", () =>
      apiClient.put<AiSettings>("/api/settings/ai/active", {
        provider: active ? settings.provider : null,
      }),
    );
    if (saved) onSaved(saved);
  }

  function removeKey() {
    if (window.confirm(`Hapus API key ${info.label} yang tersimpan?`))
      void save({ api_key: null });
  }

  const resultTone = !result
    ? null
    : result.code === "OK"
      ? "success"
      : result.status === "up"
        ? "warning"
        : result.status === "down"
          ? "error"
          : "neutral";

  const baseUrlField = (
    <label className="block" htmlFor={id("base-url")}>
      <FieldLabel>
        Base URL{info.defaultBaseUrl ? " (opsional)" : ""}
      </FieldLabel>
      <input
        id={id("base-url")}
        type="url"
        value={baseUrl}
        onChange={(event) => setBaseUrl(event.target.value)}
        maxLength={500}
        placeholder={info.defaultBaseUrl ?? "http://ollama:11434/v1"}
        className={`${inputClass} text-xs`}
        style={inputStyle}
      />
    </label>
  );

  const apiKeyField = (
    <label className="block" htmlFor={id("api-key")}>
      <FieldLabel>API key{info.needsKey ? "" : " (opsional)"}</FieldLabel>
      <input
        id={id("api-key")}
        type="password"
        autoComplete="off"
        value={apiKey}
        onChange={(event) => setApiKey(event.target.value)}
        maxLength={1000}
        disabled={!encryptionConfigured}
        placeholder={
          settings.has_api_key
            ? "•••••••• tersimpan, isi untuk mengganti"
            : "Tempel API key"
        }
        className={`${inputClass} text-xs disabled:opacity-60`}
        style={inputStyle}
      />
    </label>
  );

  return (
    <Card labelledBy={id("heading")}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <CardHeading id={id("heading")} title={info.label} />
        <div className="flex flex-wrap gap-1.5">
          {settings.is_active && <Badge tone="success">Aktif</Badge>}
          {(info.needsKey || settings.has_api_key) && (
            <Badge tone={settings.has_api_key ? "info" : "neutral"}>
              {settings.has_api_key ? "API key tersimpan" : "Belum ada API key"}
            </Badge>
          )}
        </div>
      </div>

      <div className="mt-4 space-y-4">
        {baseUrlField}
        <div>
          <label className="block" htmlFor={id("model")}>
            <FieldLabel>Model</FieldLabel>
          </label>
          <div className="mt-1 flex flex-col gap-2 sm:flex-row sm:items-start">
            <div className="min-w-0 flex-1">
              {showSelect ? (
                <select
                  id={id("model")}
                  value={model}
                  onChange={(event) => setModel(event.target.value)}
                  className={`${inputClass} mt-0 font-iosevka-charon-mono-bold text-xs`}
                  style={inputStyle}
                >
                  <option value="">— pilih model —</option>
                  {model && !fetchedModels!.includes(model) && (
                    <option value={model}>{model} (tersimpan)</option>
                  )}
                  {fetchedModels!.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
              ) : (
                <>
                  <input
                    id={id("model")}
                    list={id("models")}
                    value={model}
                    onChange={(event) => setModel(event.target.value)}
                    maxLength={200}
                    placeholder={info.suggestedModels[0] ?? "Nama model"}
                    className={`${inputClass} mt-0 font-iosevka-charon-mono-bold text-xs`}
                    style={inputStyle}
                  />
                  <datalist id={id("models")}>
                    {[
                      ...new Set([
                        ...info.suggestedModels,
                        ...(fetchedModels ?? []),
                      ]),
                    ].map((name) => (
                      <option key={name} value={name} />
                    ))}
                  </datalist>
                </>
              )}
            </div>
            <span className="shrink-0 text-xs">
              <Button
                variant="outline"
                onClick={fetchModels}
                disabled={busy !== null}
              >
                {busy === "models" ? "Mengambil..." : "Ambil daftar model"}
              </Button>
            </span>
          </div>
          {fetchedModels !== null && (
            <Hint>
              {`${fetchedModels.length} model ditemukan. `}
              {fetchedModels.length > 0 && (
                <button
                  type="button"
                  onClick={() => setManualModel((manual) => !manual)}
                  className="cursor-pointer underline underline-offset-2"
                  style={{ color: extendedColor.action.primary }}
                >
                  {manualModel ? "Pilih dari daftar" : "Ketik manual"}
                </button>
              )}
            </Hint>
          )}
        </div>
        {apiKeyField}
      </div>

      <div className="mt-4 space-y-3">
        {settings.updated_at && (
          <p
            className="font-inter-regular text-[11px]"
            style={{ color: extendedColor.text.secondary }}
          >
            Terakhir diubah {formatDateTime(settings.updated_at)}
          </p>
        )}
        {error && <Alert tone="error">{error}</Alert>}
        {result && resultTone && (
          <Alert tone={resultTone}>
            {probeMessage(result, "Pengaturan belum lengkap")}
            {result.latency_ms !== null && ` · ${result.latency_ms} ms`}
            {result.resolved_base_url && (
              <>
                <br />
                Base URL disesuaikan menjadi{" "}
                <Code>{result.resolved_base_url}</Code>. Klik Simpan untuk
                menyimpannya.
              </>
            )}
          </Alert>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap gap-2">
            {settings.is_active ? (
              <Button
                variant="outline"
                onClick={() => setActive(false)}
                disabled={busy !== null}
              >
                Nonaktifkan
              </Button>
            ) : (
              <Button
                variant="secondary"
                onClick={() => setActive(true)}
                disabled={busy !== null || changed}
                title={changed ? "Simpan dulu perubahan" : undefined}
              >
                Jadikan provider aktif
              </Button>
            )}
            {settings.has_api_key && (
              <Button
                variant="outline"
                onClick={removeKey}
                disabled={busy !== null}
              >
                Hapus API key
              </Button>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              onClick={runTest}
              disabled={busy !== null}
            >
              {busy === "test" ? "Mengetes..." : "Tes koneksi"}
            </Button>
            <Button onClick={submit} disabled={busy !== null || !changed}>
              {busy === "save" ? "Menyimpan..." : "Simpan"}
            </Button>
          </div>
        </div>
      </div>
    </Card>
  );
}
