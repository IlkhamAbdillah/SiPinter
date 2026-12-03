"""Catch the two ways the OCR models break, so one bad page can't ruin a grade.

Seen in the public baseline (see README, "Hasil baseline"):

- **Loops**: the model repeats a character or phrase until it hits ``max_tokens``
  (e.g. ``"... N12, 1000000000..."`` for 3,800 characters).
- **Commentary**: after a correct transcription the model adds a paragraph such as
  ``"Note: The handwritten text is transcribed as-is ..."``.

``clean`` fixes both without a model call. ``GuardedBackend`` first retries a looping
sample once with a repetition penalty, and only collapses the loop if the retry still
loops. The AI service should reuse this module.
"""

from __future__ import annotations

import re
from typing import Any

from .dataset import Sample

# A unit of 1-200 characters repeated 5+ times in a row...
_LOOP = re.compile(r"(.{1,200}?)\1{4,}", re.DOTALL)
# ...counts as a loop only if the repeated span is long. Short repeats ("....", "----"
# on an answer line, "ha ha ha") are real text.
MIN_LOOP_CHARS = 100

# A paragraph starting with "Note:" after a blank line, up to the end of the output.
_COMMENTARY = re.compile(r"\n[ \t]*\n[ \t]*(?:\*\*|\()?Notes?(?:\*\*)?\s*:.*\Z", re.DOTALL | re.IGNORECASE)

# Output budget per sample kind. A loop stops here instead of running to the context limit.
MAX_TOKENS_BY_KIND = {"line": 256, "region": 1024, "page": 4096}

# Sent only on the retry: vLLM's repetition_penalty (OpenRouter accepts it too).
RETRY_PARAMS: dict[str, Any] = {"extra_body": {"repetition_penalty": 1.1}}


def find_loop(text: str) -> re.Match[str] | None:
    """The first long run of one repeated unit, or None."""
    for m in _LOOP.finditer(text):
        if len(m.group(0)) >= MIN_LOOP_CHARS:
            return m
    return None


def collapse_loops(text: str) -> str:
    """Replace every long repeated run with a single copy of its unit."""
    out, pos = [], 0
    for m in _LOOP.finditer(text):
        if len(m.group(0)) >= MIN_LOOP_CHARS:
            out += [text[pos : m.start()], m.group(1)]
            pos = m.end()
    return "".join(out) + text[pos:]


def strip_commentary(text: str) -> str:
    m = _COMMENTARY.search(text)
    return text[: m.start()].rstrip() if m else text


def clean(text: str) -> tuple[str, list[str]]:
    """Return (cleaned text, what was fixed) using only text rules."""
    flags = []
    stripped = strip_commentary(text)
    if stripped.strip() != text.strip():
        flags.append("commentary")
        text = stripped
    if find_loop(text):
        flags.append("loop")
        text = collapse_loops(text)
    return text, flags


class GuardedBackend:
    """Wraps a backend: retries a looping output once, then cleans it.

    ``flags[sample_id]`` records what happened (``retried``, ``loop``, ``commentary``),
    so a run can report how often the guard stepped in.
    """

    def __init__(self, inner: Any) -> None:
        self.inner = inner
        self.flags: dict[str, list[str]] = {}

    def transcribe(self, sample: Sample) -> str:
        text = self.inner.transcribe(sample)
        flags = []
        if find_loop(strip_commentary(text)) and getattr(self.inner, "supports_extra_params", False):
            flags.append("retried")
            text = self.inner.transcribe(sample, extra_params=RETRY_PARAMS)
        text, fixed = clean(text)
        self.flags[sample.id] = flags + fixed  # one key per sample, so threads don't collide
        return text
