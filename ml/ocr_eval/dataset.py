"""Evaluation set loading.

An evaluation set is a folder with an ``images/`` subfolder and a ``labels.jsonl``
file. Each line of ``labels.jsonl`` is one sample::

    {"id": "uts-if101-001-p1", "image": "images/uts-if101-001-p1.png",
     "text": "Jawaban mahasiswa persis seperti tertulis...", "kind": "page",
     "writer": "w01"}

- ``id``     unique, anonymous (never a NIM or a name)
- ``image``  path relative to the evaluation folder
- ``text``   ground-truth transcription; empty string means "not labeled yet"
- ``kind``   optional: "page" (default), "region" or "line"
- ``writer`` optional anonymous writer id, so results can be split per writer
"""

from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path

KINDS = ("page", "region", "line")


@dataclass(frozen=True)
class Sample:
    id: str
    image: Path
    text: str
    kind: str = "page"
    writer: str | None = None

    @property
    def labeled(self) -> bool:
        return bool(self.text.strip())


def load_samples(data_dir: Path, labels_file: str = "labels.jsonl") -> list[Sample]:
    """Load and validate every sample, labeled or not."""
    data_dir = Path(data_dir)
    path = data_dir / labels_file
    if not path.is_file():
        raise FileNotFoundError(f"labels file not found: {path}")

    samples: list[Sample] = []
    seen: set[str] = set()
    with path.open(encoding="utf-8") as f:
        for lineno, line in enumerate(f, 1):
            line = line.strip()
            if not line:
                continue
            where = f"{path}:{lineno}"
            try:
                rec = json.loads(line)
            except json.JSONDecodeError as e:
                raise ValueError(f"{where}: invalid JSON: {e}") from e
            if not isinstance(rec, dict):
                raise ValueError(f"{where}: each line must be a JSON object")
            for key in ("id", "image", "text"):
                if key not in rec:
                    raise ValueError(f"{where}: missing field '{key}'")

            sample_id = str(rec["id"])
            if sample_id in seen:
                raise ValueError(f"{where}: duplicate id '{sample_id}'")
            seen.add(sample_id)

            image = data_dir / rec["image"]
            if not image.is_file():
                raise ValueError(f"{where}: image not found: {image}")

            kind = rec.get("kind") or "page"
            if kind not in KINDS:
                raise ValueError(f"{where}: kind must be one of {KINDS}, got '{kind}'")

            text = rec["text"]
            if not isinstance(text, str):
                raise ValueError(f"{where}: 'text' must be a string")

            samples.append(
                Sample(
                    id=sample_id,
                    image=image,
                    text=text,
                    kind=kind,
                    writer=rec.get("writer") or None,
                )
            )

    if not samples:
        raise ValueError(f"{path}: no samples")
    return samples
