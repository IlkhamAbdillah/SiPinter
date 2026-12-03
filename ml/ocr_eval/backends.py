"""Ways to get a transcription for one sample.

- ``OpenAICompatibleBackend``: any OpenAI-style chat endpoint that accepts images.
  This covers models served with ``vllm serve`` (LightOnOCR, Qwen3-VL, ...) and
  hosted APIs such as OpenRouter. Production will serve models the same way.
- ``ChandraBackend``: Chandra needs its own prompt and output parsing, so it goes
  through the official ``chandra-ocr`` package.
- ``PredictionsFileBackend``: score transcriptions produced elsewhere (a hosted
  API, a Colab run, a fine-tuned checkpoint) without re-running the model.
"""

from __future__ import annotations

import base64
import json
from pathlib import Path
from typing import Any, Protocol

from .dataset import Sample
from .guard import MAX_TOKENS_BY_KIND

_MIME = {".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp"}


class Backend(Protocol):
    def transcribe(self, sample: Sample) -> str: ...


def image_data_url(path: Path) -> str:
    mime = _MIME.get(path.suffix.lower())
    if mime is None:
        raise ValueError(f"unsupported image type '{path.suffix}' (use PNG, JPEG or WebP): {path}")
    return f"data:{mime};base64,{base64.b64encode(path.read_bytes()).decode('ascii')}"


class OpenAICompatibleBackend:
    def __init__(
        self,
        model: str,
        base_url: str,
        api_key: str | None = None,
        prompt: str = "",
        params: dict[str, Any] | None = None,
        timeout: float = 600.0,
    ) -> None:
        from openai import OpenAI  # imported lazily so tests don't need it

        # vLLM ignores the key, but the client requires a value.
        self.client = OpenAI(base_url=base_url, api_key=api_key or "EMPTY", timeout=timeout)
        self.model = model
        self.prompt = prompt
        self.params = {"temperature": 0.0, **(params or {})}

    supports_extra_params = True  # GuardedBackend may retry with a repetition penalty

    def transcribe(self, sample: Sample, extra_params: dict[str, Any] | None = None) -> str:
        params = {"max_tokens": MAX_TOKENS_BY_KIND.get(sample.kind, 4096), **self.params, **(extra_params or {})}
        # Both the preset and the guard's retry may set extra_body: keep both.
        extra_body = {**self.params.get("extra_body", {}), **(extra_params or {}).get("extra_body", {})}
        if extra_body:
            params["extra_body"] = extra_body
        content: list[dict[str, Any]] = [
            {"type": "image_url", "image_url": {"url": image_data_url(sample.image)}}
        ]
        if self.prompt:
            content.append({"type": "text", "text": self.prompt})
        response = self.client.chat.completions.create(
            model=self.model,
            messages=[{"role": "user", "content": content}],
            **params,
        )
        return response.choices[0].message.content or ""


class ChandraBackend:
    def __init__(self, method: str = "vllm") -> None:
        try:
            from chandra.model import InferenceManager
            from chandra.model.schema import BatchInputItem
        except ImportError as e:
            raise RuntimeError("Chandra needs `pip install chandra-ocr` (and `chandra_vllm` running)") from e
        self._item = BatchInputItem
        self._manager = InferenceManager(method=method)

    def transcribe(self, sample: Sample) -> str:
        from PIL import Image

        with Image.open(sample.image) as im:
            item = self._item(image=im.convert("RGB"), prompt_type="ocr_layout")
            return self._manager.generate([item])[0].markdown


class PredictionsFileBackend:
    """Reads a JSONL file of {"id": ..., "prediction": ...} records."""

    def __init__(self, path: Path) -> None:
        self.predictions: dict[str, str] = {}
        with Path(path).open(encoding="utf-8") as f:
            for lineno, line in enumerate(f, 1):
                if not line.strip():
                    continue
                rec = json.loads(line)
                if "id" not in rec or "prediction" not in rec:
                    raise ValueError(f"{path}:{lineno}: need 'id' and 'prediction'")
                self.predictions[str(rec["id"])] = rec["prediction"] or ""

    def transcribe(self, sample: Sample) -> str:
        if sample.id not in self.predictions:
            raise KeyError(f"no prediction for id '{sample.id}'")
        return self.predictions[sample.id]
