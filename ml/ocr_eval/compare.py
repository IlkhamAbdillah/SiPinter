"""Print a markdown table comparing every run in the results folder.

    python -m ocr_eval.compare            # all runs, best CER first
    python -m ocr_eval.compare --latest   # only the newest run per name
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Any

COLUMNS = [
    ("Run", "name", "{}"),
    ("n", "n", "{}"),
    ("CER", "cer_strict", "{:.2%}"),
    ("CER loose", "cer_loose", "{:.2%}"),
    ("WER", "wer_strict", "{:.2%}"),
    ("s/sample", "seconds_per_sample", "{:.2f}"),
    ("samples/hr", "samples_per_hour", "{}"),
    ("$/1000", "est_cost_per_1000", "{:.2f}"),
    ("errors", "n_errors", "{}"),
]


def load_summaries(results_dir: Path, latest_only: bool = False) -> list[dict[str, Any]]:
    summaries = []
    for path in sorted(results_dir.glob("*/summary.json")):
        data = json.loads(path.read_text(encoding="utf-8"))
        data["_dir"] = path.parent.name
        summaries.append(data)
    if latest_only:
        newest: dict[str, dict[str, Any]] = {}
        for s in summaries:
            if s["name"] not in newest or s.get("created", "") > newest[s["name"]].get("created", ""):
                newest[s["name"]] = s
        summaries = list(newest.values())
    return sorted(summaries, key=lambda s: s.get("cer_strict", 1.0))


def to_markdown(summaries: list[dict[str, Any]]) -> str:
    lines = ["| " + " | ".join(c[0] for c in COLUMNS) + " |", "|" + "---|" * len(COLUMNS)]
    for s in summaries:
        cells = []
        for _, key, fmt in COLUMNS:
            value = s.get(key)
            cells.append("—" if value is None else fmt.format(value))
        lines.append("| " + " | ".join(cells) + " |")
    return "\n".join(lines)


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--results", type=Path, default=Path("results"))
    p.add_argument("--latest", action="store_true", help="newest run per name only")
    args = p.parse_args(argv)
    summaries = load_summaries(args.results, args.latest)
    if not summaries:
        print(f"No runs found in {args.results}", file=sys.stderr)
        return 1
    print(to_markdown(summaries))
    return 0


if __name__ == "__main__":
    sys.exit(main())
