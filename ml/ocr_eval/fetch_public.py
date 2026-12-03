"""Build a provisional evaluation set from public handwriting datasets.

    python -m ocr_eval.fetch_public --dataset openhand-ind --n 150 --out data/openhand-ind
    python -m ocr_eval.fetch_public --dataset iam-line --n 150 --out data/iam-line

There is no public set of Indonesian handwritten exam pages, so these two stand
in until we have our own scans:

- ``openhand-ind``: Indonesian text in *synthetic* handwriting (to-be/OpenHand-Synth,
  CC BY 4.0, attribution: Toon Beerten). Tests the language.
- ``iam-line``: *real* English handwriting, one line per sample (Teklia/IAM-line,
  MIT). Tests real pen strokes.

Rankings from these are provisional; confirm them on real Indonesian pages.

The output folder has the same layout as ``prepare.py`` (``images/`` +
``labels.jsonl``) plus ``source.json`` recording where the data came from.
Needs ``pip install datasets``. Only the test split is streamed; nothing else
from the dataset is downloaded.
"""

from __future__ import annotations

import argparse
import io
import json
import random
import re
import sys
from collections.abc import Callable, Iterable
from dataclasses import dataclass
from pathlib import Path
from typing import Any


@dataclass(frozen=True)
class PublicSet:
    repo: str
    split: str
    kind: str  # "line" or "region"
    license: str
    attribution: str
    keep: Callable[[dict[str, Any]], bool] = lambda row: True
    writer: Callable[[dict[str, Any]], str | None] = lambda row: None
    clean: Callable[[str], str] = lambda text: text


def detokenize_iam(text: str) -> str:
    """IAM puts spaces around punctuation ("bedroom ." / "Appleton ,"); undo that.

    Otherwise strict CER would charge every model for writing normal punctuation.
    """
    text = re.sub(r" ([.,;:!?)\]'])", r"\1", text)
    text = re.sub(r"([(\[]) ", r"\1", text)
    text = re.sub(r'" (.*?) "', r'"\1"', text)
    # A quote opened or closed on another line.
    text = re.sub(r'^" ', '"', text)
    text = re.sub(r' "$', '"', text)
    return text


def _openhand_writer(row: dict[str, Any]) -> str | None:
    wid = row.get("writer_id")
    return None if wid is None else f"openhand-w{int(wid):03d}"


PUBLIC_SETS: dict[str, PublicSet] = {
    "openhand-ind": PublicSet(
        repo="to-be/OpenHand-Synth",
        split="test",
        kind="region",
        license="CC BY 4.0",
        attribution="OpenHand-Synth by Toon Beerten (https://huggingface.co/datasets/to-be/OpenHand-Synth)",
        keep=lambda row: row.get("language") == "ind",
        writer=_openhand_writer,
        # Line breaks are stored as a literal backslash-n.
        clean=lambda text: text.replace("\\n", "\n"),
    ),
    "iam-line": PublicSet(
        repo="Teklia/IAM-line",
        split="test",
        kind="line",
        license="MIT",
        attribution="IAM Handwriting Database, line split by Teklia (https://huggingface.co/datasets/Teklia/IAM-line)",
        clean=detokenize_iam,
    ),
}


def reservoir_sample(rows: Iterable[dict[str, Any]], n: int, seed: int) -> list[dict[str, Any]]:
    """Uniform sample of n rows from a stream of unknown length, in stream order.

    The same stream and seed always give the same sample.
    """
    rng = random.Random(seed)
    kept: list[tuple[int, dict[str, Any]]] = []
    for i, row in enumerate(rows):
        if len(kept) < n:
            kept.append((i, row))
        else:
            j = rng.randint(0, i)
            if j < n:
                kept[j] = (i, row)
    kept.sort(key=lambda pair: pair[0])
    return [row for _, row in kept]


def _to_pil(image: Any):
    """Accept a PIL image or an undecoded {"bytes": ...} datasets image."""
    from PIL import Image

    if isinstance(image, dict):
        data = image.get("bytes")
        if data is None:
            raise ValueError("image has no bytes")
        return Image.open(io.BytesIO(data))
    return image


def rows_to_eval_set(
    rows: Iterable[dict[str, Any]],
    out: Path,
    prefix: str,
    spec: PublicSet,
    n: int,
    seed: int = 0,
) -> int:
    """Filter, sample and write rows as an evaluation folder. Returns samples written."""
    out = Path(out)
    labels = out / "labels.jsonl"
    if labels.exists():
        raise FileExistsError(f"{labels} already exists; use a new --out folder")
    images = out / "images"
    images.mkdir(parents=True, exist_ok=True)

    chosen = reservoir_sample((r for r in rows if spec.keep(r) and (r.get("text") or "").strip()), n, seed)
    with labels.open("w", encoding="utf-8") as f:
        for i, row in enumerate(chosen, 1):
            sample_id = f"{prefix}-{i:04d}"
            with _to_pil(row["image"]) as im:
                im.convert("RGB").save(images / f"{sample_id}.png")
            record = {
                "id": sample_id,
                "image": f"images/{sample_id}.png",
                "text": spec.clean(row["text"]),
                "kind": spec.kind,
                "writer": spec.writer(row),
            }
            f.write(json.dumps(record, ensure_ascii=False) + "\n")

    source = {
        "dataset": spec.repo,
        "split": spec.split,
        "license": spec.license,
        "attribution": spec.attribution,
        "n": len(chosen),
        "seed": seed,
    }
    (out / "source.json").write_text(json.dumps(source, indent=2, ensure_ascii=False), encoding="utf-8")
    return len(chosen)


def stream_rows(spec: PublicSet) -> Iterable[dict[str, Any]]:
    try:
        from datasets import Image, load_dataset
    except ImportError as e:
        raise SystemExit("fetch_public needs `pip install datasets`") from e

    ds = load_dataset(spec.repo, split=spec.split, streaming=True)
    # Keep images as raw bytes: only the sampled ones get decoded.
    return ds.cast_column("image", Image(decode=False))


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--dataset", choices=sorted(PUBLIC_SETS), required=True)
    p.add_argument("--n", type=int, default=150, help="number of samples")
    p.add_argument("--seed", type=int, default=0)
    p.add_argument("--out", type=Path, default=None, help="default: data/<dataset>")
    args = p.parse_args(argv)
    if args.n < 1:
        p.error("--n must be at least 1")

    spec = PUBLIC_SETS[args.dataset]
    out = args.out or Path("data") / args.dataset
    print(f"Streaming {spec.repo} ({spec.split}) ...")
    try:
        written = rows_to_eval_set(stream_rows(spec), out, args.dataset, spec, args.n, args.seed)
    except FileExistsError as e:
        print(e, file=sys.stderr)
        return 1
    print(f"Wrote {written} sample(s) to {out}  ({spec.license}; cite: {spec.attribution})")
    return 0


if __name__ == "__main__":
    sys.exit(main())
