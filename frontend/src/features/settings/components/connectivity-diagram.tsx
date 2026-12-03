"use client";

import { useState } from "react";

import { Button } from "@/components/layout/Button";
import { Badge, Card, CardHeading } from "@/features/exams/components/ui";
import { apiClient } from "@/lib/api-client";
import { extendedColor } from "@/utils/extendedColor";
import {
  type AiProvider,
  type ProbeResult,
  probeMessage,
  providerInfo,
} from "../types";

type NodeId =
  | "browser"
  | "proxy"
  | "frontend"
  | "backend"
  | "database"
  | "storage"
  | "ai_provider";
type EdgeId = `${NodeId}-${NodeId}`;
type State = "idle" | "running" | "up" | "warn" | "down" | "not_configured";

const NODE_W = 170;
const NODE_H = 62;

const nodes: Record<
  NodeId,
  { x: number; y: number; title: string; subtitle: string }
> = {
  browser: { x: 20, y: 199, title: "Pengguna", subtitle: "Browser" },
  proxy: { x: 240, y: 199, title: "nginx", subtitle: "Reverse proxy" },
  frontend: { x: 470, y: 70, title: "Frontend", subtitle: "Next.js" },
  backend: { x: 470, y: 330, title: "Backend API", subtitle: "Express" },
  database: { x: 760, y: 50, title: "PostgreSQL", subtitle: "Database (RDS)" },
  storage: { x: 760, y: 199, title: "S3", subtitle: "Penyimpanan file" },
  ai_provider: {
    x: 760,
    y: 348,
    title: "AI provider",
    subtitle: "OCR + penilaian (LLM)",
  },
};

const edges: [NodeId, NodeId][] = [
  ["browser", "proxy"],
  ["proxy", "frontend"],
  ["proxy", "backend"],
  ["backend", "database"],
  ["backend", "storage"],
  ["backend", "ai_provider"],
];

type Step = {
  key: string;
  label: string;
  /** Edges a request of this step travels along, in order. */
  path: EdgeId[];
  /** The node whose health this step decides. */
  target: NodeId;
  notConfigured: string;
  run: () => Promise<ProbeResult>;
};

/** A check made from the browser itself: the time it takes to fetch `url`. */
async function browserProbe(
  url: string,
  init: RequestInit = {},
): Promise<ProbeResult> {
  const started = performance.now();
  try {
    const response = await fetch(url, {
      cache: "no-store",
      credentials: "include",
      ...init,
    });
    const latency_ms = Math.round(performance.now() - started);
    return response.ok
      ? { status: "up", code: "OK", latency_ms }
      : {
          status: "down",
          code: "HTTP_ERROR",
          latency_ms,
          http_status: response.status,
        };
  } catch {
    return { status: "down", code: "UNREACHABLE", latency_ms: null };
  }
}

const serverProbe = (target: string) => () =>
  apiClient.get<ProbeResult>(`/api/settings/connectivity/${target}`);

const steps: Step[] = [
  {
    key: "frontend",
    label: "Browser → nginx → Frontend",
    path: ["browser-proxy", "proxy-frontend"],
    target: "frontend",
    notConfigured: "",
    run: () => browserProbe(window.location.pathname, { method: "HEAD" }),
  },
  {
    key: "backend",
    label: "Browser → nginx → Backend API",
    path: ["browser-proxy", "proxy-backend"],
    target: "backend",
    notConfigured: "",
    run: () => browserProbe("/api/health"),
  },
  {
    key: "database",
    label: "Backend → PostgreSQL",
    path: ["backend-database"],
    target: "database",
    notConfigured: "",
    run: serverProbe("database"),
  },
  {
    key: "storage",
    label: "Backend → S3 (tulis + hapus objek uji)",
    path: ["backend-storage"],
    target: "storage",
    notConfigured: "S3_BUCKET belum diisi di server",
    run: serverProbe("storage"),
  },
  {
    key: "ai_provider",
    label: "Backend → AI provider aktif",
    path: ["backend-ai_provider"],
    target: "ai_provider",
    notConfigured: "Belum ada provider aktif di tab AI Provider",
    run: serverProbe("ai_provider"),
  },
];

/** Every step is shown for at least this long so the animation can be followed. */
const MIN_STEP_MS = 700;

function resultState(result: ProbeResult): State {
  if (result.status === "not_configured") return "not_configured";
  if (result.status === "down") return "down";
  return result.code === "OK" ? "up" : "warn";
}

const stateColors: Record<
  State,
  { stroke: string; fill: string; text: string }
> = {
  idle: {
    stroke: extendedColor.border.default,
    fill: extendedColor.surface.default,
    text: extendedColor.text.secondary,
  },
  running: {
    stroke: extendedColor.status.info,
    fill: extendedColor.status["info-surface"],
    text: extendedColor.status.info,
  },
  up: {
    stroke: extendedColor.status.success,
    fill: extendedColor.status["success-surface"],
    text: extendedColor.status.success,
  },
  warn: {
    stroke: extendedColor.status.warning,
    fill: extendedColor.status["warning-surface"],
    text: extendedColor.status.warning,
  },
  down: {
    stroke: extendedColor.status.error,
    fill: extendedColor.status["warning-surface"],
    text: extendedColor.status.error,
  },
  not_configured: {
    stroke: extendedColor.text.secondary,
    fill: extendedColor.surface.subtle,
    text: extendedColor.text.secondary,
  },
};

const stateLabels: Record<State, string> = {
  idle: "Belum dites",
  running: "Mengetes…",
  up: "Terhubung",
  warn: "Perlu dicek",
  down: "Gagal",
  not_configured: "Belum dikonfigurasi",
};

function edgePath(from: NodeId, to: NodeId): string {
  const a = nodes[from];
  const b = nodes[to];
  const x1 = a.x + NODE_W;
  const y1 = a.y + NODE_H / 2;
  const x2 = b.x;
  const y2 = b.y + NODE_H / 2;
  const mid = (x1 + x2) / 2;
  return `M${x1},${y1} C${mid},${y1} ${mid},${y2} ${x2},${y2}`;
}

type Row = { step: Step; state: State; result?: ProbeResult };

/**
 * Animated map of every service a request touches, from the user's browser to the database,
 * file storage and AI. "Jalankan tes" walks the map step by step with real requests.
 */
export function ConnectivityDiagram({
  activeProvider,
  activeModel,
}: {
  activeProvider: AiProvider | null;
  activeModel: string | null;
}) {
  const [nodeStates, setNodeStates] = useState<Partial<Record<NodeId, State>>>(
    {},
  );
  const [edgeStates, setEdgeStates] = useState<Partial<Record<EdgeId, State>>>(
    {},
  );
  const [latency, setLatency] = useState<
    Partial<Record<NodeId, number | null>>
  >({});
  const [rows, setRows] = useState<Row[]>(
    steps.map((step) => ({ step, state: "idle" })),
  );
  const [running, setRunning] = useState(false);

  async function runAll() {
    setRunning(true);
    setNodeStates({ browser: "up" });
    setEdgeStates({});
    setLatency({});
    setRows(steps.map((step) => ({ step, state: "idle" })));

    for (const [index, step] of steps.entries()) {
      setRows((current) =>
        current.map((row, i) =>
          i === index ? { ...row, state: "running" } : row,
        ),
      );
      setNodeStates((current) => ({ ...current, [step.target]: "running" }));
      setEdgeStates((current) => ({
        ...current,
        ...Object.fromEntries(step.path.map((edge) => [edge, "running"])),
      }));

      const [result] = await Promise.all([
        step
          .run()
          .catch((): ProbeResult => ({
            status: "down",
            code: "UNREACHABLE",
            latency_ms: null,
          })),
        new Promise((resolve) => setTimeout(resolve, MIN_STEP_MS)),
      ]);
      const state = resultState(result);

      setRows((current) =>
        current.map((row, i) =>
          i === index ? { ...row, state, result } : row,
        ),
      );
      setLatency((current) => ({
        ...current,
        [step.target]: result.latency_ms,
      }));
      setNodeStates((current) => {
        const next = { ...current, [step.target]: state };
        // nginx is healthy when anything behind it answered.
        if (step.path.includes("browser-proxy")) {
          next.proxy = state === "up" || current.proxy === "up" ? "up" : state;
        }
        // The browser reaches the API only through the backend's own checks.
        return next;
      });
      setEdgeStates((current) => {
        const next = { ...current };
        for (const edge of step.path) {
          // A shared edge stays green once any request crossed it.
          next[edge] =
            edge === "browser-proxy" && current[edge] === "up" ? "up" : state;
        }
        return next;
      });
    }
    setRunning(false);
  }

  // The last test knows the provider and model active now, even if they changed since the page loaded.
  const providerResult = rows.find(
    (row) => row.step.key === "ai_provider",
  )?.result;
  const provider = providerResult
    ? (providerResult.provider ?? null)
    : activeProvider;
  const model = providerResult ? (providerResult.model ?? null) : activeModel;
  const providerLabel = provider
    ? `${providerInfo[provider].label}${model ? ` · ${model}` : ""}`
    : "Belum dipilih";

  return (
    <div className="space-y-4">
      <Card labelledBy="connectivity-heading">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <CardHeading id="connectivity-heading" title="Peta konektivitas" />
          <span className="text-xs">
            <Button onClick={runAll} disabled={running}>
              {running ? "Mengetes…" : "Jalankan tes"}
            </Button>
          </span>
        </div>

        <div className="mt-4 overflow-x-auto">
          <svg
            viewBox="0 0 950 462"
            role="img"
            aria-label="Diagram alur dari browser ke nginx, frontend, backend API, database, S3, dan AI provider"
            className="min-w-[720px] w-full"
          >
            <style>{`
              .flow { stroke-dasharray: 6 8; animation: flow 0.6s linear infinite; }
              .pulse { transform-box: fill-box; transform-origin: center; animation: pulse 1s ease-in-out infinite; }
              @keyframes flow { to { stroke-dashoffset: -14; } }
              @keyframes pulse { 0%, 100% { opacity: 0.25; transform: scale(1); } 50% { opacity: 0.7; transform: scale(1.06); } }
              @media (prefers-reduced-motion: reduce) { .flow, .pulse { animation: none; } }
            `}</style>
            <defs>
              {(Object.keys(stateColors) as State[]).map((state) => (
                <marker
                  key={state}
                  id={`arrow-${state}`}
                  viewBox="0 0 10 10"
                  refX="9"
                  refY="5"
                  markerWidth="7"
                  markerHeight="7"
                  orient="auto-start-reverse"
                >
                  <path
                    d="M0,0 L10,5 L0,10 z"
                    fill={stateColors[state].stroke}
                  />
                </marker>
              ))}
            </defs>

            {edges.map(([from, to]) => {
              const state = edgeStates[`${from}-${to}`] ?? "idle";
              return (
                <path
                  key={`${from}-${to}`}
                  d={edgePath(from, to)}
                  fill="none"
                  stroke={stateColors[state].stroke}
                  strokeWidth={state === "idle" ? 1.5 : 2.5}
                  markerEnd={`url(#arrow-${state})`}
                  className={state === "running" ? "flow" : undefined}
                />
              );
            })}

            {(Object.keys(nodes) as NodeId[]).map((id) => {
              const node = nodes[id];
              const state = nodeStates[id] ?? "idle";
              const colors = stateColors[state];
              const ms = latency[id];
              const subtitle =
                id === "ai_provider" ? providerLabel : node.subtitle;
              return (
                <g key={id}>
                  {state === "running" && (
                    <rect
                      className="pulse"
                      x={node.x - 5}
                      y={node.y - 5}
                      width={NODE_W + 10}
                      height={NODE_H + 10}
                      rx={16}
                      fill="none"
                      stroke={colors.stroke}
                      strokeWidth={2}
                    />
                  )}
                  <rect
                    x={node.x}
                    y={node.y}
                    width={NODE_W}
                    height={NODE_H}
                    rx={12}
                    fill={colors.fill}
                    stroke={colors.stroke}
                    strokeWidth={1.5}
                  />
                  <text
                    x={node.x + 14}
                    y={node.y + 25}
                    fontSize={14}
                    fontWeight={700}
                    fill={extendedColor.text.primary}
                  >
                    {node.title}
                  </text>
                  <text
                    x={node.x + 14}
                    y={node.y + 44}
                    fontSize={11}
                    fill={extendedColor.text.secondary}
                  >
                    {subtitle.length > 26
                      ? `${subtitle.slice(0, 25)}…`
                      : subtitle}
                    <title>{subtitle}</title>
                  </text>
                  <circle
                    cx={node.x + NODE_W - 16}
                    cy={node.y + 16}
                    r={5}
                    fill={colors.stroke}
                  />
                  {ms !== undefined && ms !== null && (
                    <text
                      x={node.x + NODE_W - 12}
                      y={node.y + NODE_H + 15}
                      fontSize={11}
                      textAnchor="end"
                      fill={colors.text}
                    >
                      {ms} ms
                    </text>
                  )}
                </g>
              );
            })}
          </svg>
        </div>

        <div
          className="mt-2 flex flex-wrap gap-3 font-inter-regular text-[11px]"
          style={{ color: extendedColor.text.secondary }}
        >
          {(["up", "warn", "down", "not_configured", "running"] as State[]).map(
            (state) => (
              <span key={state} className="inline-flex items-center gap-1.5">
                <span
                  className="inline-block size-2.5 rounded-full"
                  style={{ backgroundColor: stateColors[state].stroke }}
                />
                {stateLabels[state]}
              </span>
            ),
          )}
        </div>
      </Card>

      <Card labelledBy="connectivity-results-heading">
        <CardHeading id="connectivity-results-heading" title="Hasil tes" />
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[560px] font-inter-regular text-xs">
            <thead style={{ color: extendedColor.text.secondary }}>
              <tr
                className="border-b"
                style={{ borderColor: extendedColor.border.default }}
              >
                <th className="px-3 py-2 text-left">Jalur</th>
                <th className="px-3 py-2 text-left">Status</th>
                <th className="px-3 py-2 text-right">Waktu</th>
                <th className="px-3 py-2 text-left">Keterangan</th>
              </tr>
            </thead>
            <tbody style={{ color: extendedColor.text.primary }}>
              {rows.map(({ step, state, result }) => (
                <tr
                  key={step.key}
                  className="border-b last:border-b-0"
                  style={{ borderColor: extendedColor.border.default }}
                >
                  <td className="px-3 py-2">{step.label}</td>
                  <td className="px-3 py-2">
                    <Badge
                      tone={
                        state === "up"
                          ? "success"
                          : state === "warn"
                            ? "warning"
                            : state === "down"
                              ? "error"
                              : state === "running"
                                ? "info"
                                : "neutral"
                      }
                    >
                      {stateLabels[state]}
                    </Badge>
                  </td>
                  <td className="px-3 py-2 text-right">
                    {result?.latency_ms != null
                      ? `${result.latency_ms} ms`
                      : "—"}
                  </td>
                  <td
                    className="px-3 py-2"
                    style={{ color: extendedColor.text.secondary }}
                  >
                    {result ? probeMessage(result, step.notConfigured) : "—"}
                    {step.key === "ai_provider" && result?.provider && (
                      <>
                        {" · "}
                        {providerInfo[result.provider].label}
                        {result.model && (
                          <>
                            , model{" "}
                            <span className="font-iosevka-charon-mono-bold">
                              {result.model}
                            </span>
                          </>
                        )}
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
