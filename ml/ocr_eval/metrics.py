"""Text cleanup and error rates (CER / WER).

Two normalization modes are reported:

- ``strict``: only whitespace is collapsed (line breaks count as a space).
  Case and punctuation errors count. This is the number to quote.
- ``loose``: also lowercases and drops punctuation. Closer to what matters for
  grading essays by keywords / semantic similarity.

``[?]`` in a reference marks a word the human labeler could not read. It is
removed before scoring, so the model is not punished for a word nobody can
check (the model's guess there still counts as inserted characters).
"""

from __future__ import annotations

import html
import re
import unicodedata
from collections.abc import Sequence

UNREADABLE = "[?]"
MODES = ("strict", "loose")

_WS = re.compile(r"\s+")
_PUNCT = re.compile(r"[^\w\s]|_")
_HTML_TAG = re.compile(r"<[^>]+>")
_CODE_FENCE = re.compile(r"^```[\w-]*\s*$", re.MULTILINE)
_MD_HEADING = re.compile(r"^\s{0,3}#{1,6}\s+", re.MULTILINE)
_MD_EMPHASIS = re.compile(r"(\*\*|__)(.+?)\1")
_MD_TABLE_RULE = re.compile(r"^\s*\|?(\s*:?-{3,}:?\s*\|)+\s*:?-*:?\s*$", re.MULTILINE)

try:  # rapidfuzz is much faster; the pure-Python fallback keeps tests dependency-free
    from rapidfuzz.distance import Levenshtein as _rf_levenshtein
except ImportError:  # pragma: no cover - exercised only without rapidfuzz
    _rf_levenshtein = None


def to_plain_text(text: str) -> str:
    """Strip the markdown/HTML that document VLMs like to emit.

    Applied to both prediction and reference, so it never creates a mismatch
    by itself.
    """
    text = _CODE_FENCE.sub("", text)
    text = _HTML_TAG.sub(" ", text)
    text = html.unescape(text)
    text = _MD_TABLE_RULE.sub("", text)
    text = _MD_HEADING.sub("", text)
    text = _MD_EMPHASIS.sub(r"\2", text)
    text = text.replace("|", " ")
    return text


def normalize(text: str, mode: str = "strict") -> str:
    if mode not in MODES:
        raise ValueError(f"mode must be one of {MODES}, got '{mode}'")
    text = unicodedata.normalize("NFC", text).replace(UNREADABLE, " ")
    if mode == "loose":
        text = _PUNCT.sub(" ", text.lower())
    return _WS.sub(" ", text).strip()


def edit_distance(a: Sequence, b: Sequence) -> int:
    """Levenshtein distance between two strings or two token lists."""
    if _rf_levenshtein is not None:
        return _rf_levenshtein.distance(a, b)
    if len(a) < len(b):
        a, b = b, a
    previous = list(range(len(b) + 1))
    for i, x in enumerate(a, 1):
        current = [i]
        for j, y in enumerate(b, 1):
            current.append(min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + (x != y)))
        previous = current
    return previous[-1]


def char_errors(reference: str, hypothesis: str, mode: str = "strict") -> tuple[int, int]:
    """Return (edits, reference length) at character level."""
    ref = normalize(to_plain_text(reference), mode)
    hyp = normalize(to_plain_text(hypothesis), mode)
    return edit_distance(ref, hyp), len(ref)


def word_errors(reference: str, hypothesis: str, mode: str = "strict") -> tuple[int, int]:
    """Return (edits, reference word count) at word level."""
    ref = normalize(to_plain_text(reference), mode).split()
    hyp = normalize(to_plain_text(hypothesis), mode).split()
    return edit_distance(ref, hyp), len(ref)


def rate(edits: int, length: int) -> float:
    """Error rate; an empty reference scores 0 if the hypothesis is empty too, else 1."""
    if length == 0:
        return 0.0 if edits == 0 else 1.0
    return edits / length
