"""Run one OCR model over the evaluation set and score it.

Example (LightOnOCR served by vLLM on the same machine)::

    python -m ocr_eval.run --model lightonocr-3 --data data/eval --gpu-price-per-hour 0.80

Writes ``results/<name>-<timestamp>/predictions.jsonl`` and ``summary.json``.
"""

from __future__ import annotations

import argparse
import json
import os
import statistics
import sys
import threading
import time
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime
from pathlib import Path
from typing import Any

from . import metrics
from .backends import Backend, ChandraBackend, OpenAICompatibleBackend, PredictionsFileBackend
from .dataset import Sample, load_samples
from .guard import GuardedBackend
from .presets import PRESETS


def score_sample(sample: Sample, prediction: str) -> dict[str, Any]:
    row: dict[str, Any] = {}
    for mode in metrics.MODES:
        c_edits, c_len = metrics.char_errors(sample.text, prediction, mode)
        w_edits, w_len = metrics.word_errors(sample.text, prediction, mode)
        row[f"char_edits_{mode}"], row[f"chars_{mode}"] = c_edits, c_len
        row[f"word_edits_{mode}"], row[f"words_{mode}"] = w_edits, w_len
        row[f"cer_{mode}"] = round(metrics.rate(c_edits, c_len), 4)
        row[f"wer_{mode}"] = round(metrics.rate(w_edits, w_len), 4)
    return row


def evaluate(
    samples: list[Sample],
    backend: Backend,
    concurrency: int = 1,
    out_file: Path | None = None,
) -> tuple[list[dict[str, Any]], float]:
    """Transcribe and score every sample. Returns (rows, wall-clock seconds).

    A failed request is recorded with its error and scored as an empty
    transcription, so failures lower the score instead of silently vanishing.
    """
    lock = threading.Lock()
    rows: list[dict[str, Any]] = []
    sink = out_file.open("w", encoding="utf-8") if out_file else None

    def work(sample: Sample) -> dict[str, Any]:
        started = time.perf_counter()
        error = None
        try:
            prediction = backend.transcribe(sample)
        except Exception as e:  # noqa: BLE001 - one bad sample must not stop the run
            prediction, error = "", f"{type(e).__name__}: {e}"
        row = {
            "id": sample.id,
            "kind": sample.kind,
            "writer": sample.writer,
            "seconds": round(time.perf_counter() - started, 3),
            "error": error,
            "guard": getattr(backend, "flags", {}).get(sample.id, []),
            "prediction": prediction,
            **score_sample(sample, prediction),
        }
        with lock:
            rows.append(row)
            if sink:
                sink.write(json.dumps(row, ensure_ascii=False) + "\n")
                sink.flush()
            done = len(rows)
            flag = "  ERROR " + error if error else ""
            if row["guard"]:
                flag += "  guard: " + ",".join(row["guard"])
            print(f"[{done}/{len(samples)}] {sample.id}  CER {row['cer_strict']:.3f}  {row['seconds']:.1f}s{flag}")
        return row

    wall_start = time.perf_counter()
    try:
        with ThreadPoolExecutor(max_workers=max(1, concurrency)) as pool:
            for future in as_completed([pool.submit(work, s) for s in samples]):
                future.result()
    finally:
        if sink:
            sink.close()
    wall = time.perf_counter() - wall_start

    order = {s.id: i for i, s in enumerate(samples)}
    rows.sort(key=lambda r: order[r["id"]])
    return rows, wall


def _micro(rows: list[dict[str, Any]], unit: str, mode: str) -> float:
    edits = sum(r[f"{unit}_edits_{mode}"] for r in rows)
    total = sum(r[f"{unit}s_{mode}"] for r in rows)
    return round(metrics.rate(edits, total), 4)


def summarize(
    rows: list[dict[str, Any]],
    wall_seconds: float,
    gpu_price_per_hour: float | None = None,
) -> dict[str, Any]:
    """Corpus-level (micro-averaged) error rates plus speed and cost estimates."""
    summary: dict[str, Any] = {
        "n": len(rows),
        "n_errors": sum(1 for r in rows if r["error"]),
        "n_guarded": sum(1 for r in rows if r.get("guard")),
    }
    for mode in metrics.MODES:
        summary[f"cer_{mode}"] = _micro(rows, "char", mode)
        summary[f"wer_{mode}"] = _micro(rows, "word", mode)
    summary["cer_strict_median_sample"] = round(statistics.median(r["cer_strict"] for r in rows), 4)

    by_kind: dict[str, list] = defaultdict(list)
    for r in rows:
        by_kind[r["kind"]].append(r)
    summary["cer_strict_by_kind"] = {k: _micro(v, "char", "strict") for k, v in sorted(by_kind.items())}

    summary["seconds_per_sample"] = round(statistics.mean(r["seconds"] for r in rows), 3)
    summary["wall_seconds"] = round(wall_seconds, 1)
    per_hour = len(rows) / wall_seconds * 3600 if wall_seconds > 0 else None
    summary["samples_per_hour"] = round(per_hour) if per_hour else None
    summary["gpu_price_per_hour"] = gpu_price_per_hour
    summary["est_cost_per_1000"] = (
        round(gpu_price_per_hour / per_hour * 1000, 3) if gpu_price_per_hour and per_hour else None
    )
    return summary


def build_backend(args: argparse.Namespace) -> tuple[Backend, dict[str, Any]]:
    backend, info = _build_raw_backend(args)
    if args.no_guard:
        return backend, {**info, "guard": False}
    return GuardedBackend(backend), {**info, "guard": True}


def _build_raw_backend(args: argparse.Namespace) -> tuple[Backend, dict[str, Any]]:
    preset = PRESETS[args.model]
    if preset.backend == "openai":
        model = args.model_id or preset.model
        prompt = preset.prompt if args.prompt is None else args.prompt
        api_key = os.environ.get(args.api_key_env) if args.api_key_env else None
        backend = OpenAICompatibleBackend(model, args.base_url, api_key, prompt, preset.params)
        return backend, {"model_id": model, "base_url": args.base_url, "prompt": prompt}
    if preset.backend == "chandra":
        return ChandraBackend(), {"model_id": "datalab-to/chandra-ocr-2"}
    if not args.predictions_file:
        raise SystemExit("--model file needs --predictions-file")
    return PredictionsFileBackend(args.predictions_file), {"predictions_file": str(args.predictions_file)}


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--model", choices=sorted(PRESETS), help="model preset")
    p.add_argument("--list", action="store_true", help="list presets and how to serve them")
    p.add_argument("--data", type=Path, default=Path("data/eval"), help="evaluation folder")
    p.add_argument("--labels", default="labels.jsonl", help="labels file inside --data")
    p.add_argument("--base-url", default="http://localhost:8000/v1", help="OpenAI-compatible endpoint")
    p.add_argument("--api-key-env", default=None, help="env var holding the API key (e.g. OPENROUTER_API_KEY)")
    p.add_argument("--model-id", default=None, help="override the preset's model id (e.g. a fine-tuned checkpoint)")
    p.add_argument("--prompt", default=None, help="override the preset's prompt")
    p.add_argument("--predictions-file", type=Path, default=None, help="for --model file")
    p.add_argument("--concurrency", type=int, default=1, help="parallel requests (vLLM batches them)")
    p.add_argument("--limit", type=int, default=None, help="only the first N labeled samples")
    p.add_argument("--gpu-price-per-hour", type=float, default=None, help="USD/hr, for the cost estimate")
    p.add_argument("--no-guard", action="store_true", help="score raw output (no loop/commentary guard)")
    p.add_argument("--name", default=None, help="run name (default: the preset)")
    p.add_argument("--out", type=Path, default=Path("results"), help="results folder")
    args = p.parse_args(argv)
    if not args.list and not args.model:
        p.error("--model is required (or use --list)")
    return args


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    if args.list:
        for name, preset in PRESETS.items():
            print(f"{name:20} {preset.note}")
            if preset.serve:
                print(f"{'':20} serve: {preset.serve}")
        return 0

    samples = load_samples(args.data, args.labels)
    labeled = [s for s in samples if s.labeled]
    if len(labeled) < len(samples):
        print(f"Skipping {len(samples) - len(labeled)} unlabeled sample(s) (empty 'text').")
    if args.limit:
        labeled = labeled[: args.limit]
    if not labeled:
        print("No labeled samples to evaluate.", file=sys.stderr)
        return 1

    backend, run_info = build_backend(args)
    name = args.name or args.model
    run_dir = args.out / f"{name}-{datetime.now():%Y%m%d-%H%M%S}"
    run_dir.mkdir(parents=True, exist_ok=True)

    rows, wall = evaluate(labeled, backend, args.concurrency, run_dir / "predictions.jsonl")
    summary = {
        "name": name,
        "preset": args.model,
        **run_info,
        "data": str(args.data),
        "created": datetime.now().isoformat(timespec="seconds"),
        "concurrency": args.concurrency,
        **summarize(rows, wall, args.gpu_price_per_hour),
    }
    (run_dir / "summary.json").write_text(json.dumps(summary, indent=2, ensure_ascii=False), encoding="utf-8")

    print()
    print(f"{name}: CER {summary['cer_strict']:.2%} (loose {summary['cer_loose']:.2%}), "
          f"WER {summary['wer_strict']:.2%}, {summary['seconds_per_sample']}s/sample, "
          f"{summary['n_errors']} error(s)")
    if summary["est_cost_per_1000"] is not None:
        print(f"Estimated cost: ${summary['est_cost_per_1000']} per 1000 samples")
    print(f"Saved to {run_dir}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
