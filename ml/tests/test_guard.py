from pathlib import Path

import pytest

from ocr_eval import guard
from ocr_eval.dataset import Sample

# Shapes of real failures from the public baseline.
DIGIT_LOOP = "Thought he could recognise the head of N12, 1" + "0" * 3800
COMMENTARY = (
    "Kenapa menurutmu itu tidak mungkin?\n\nGunakan kalkulator.\n\n\n"
    'Note: The handwritten text is transcribed as-is. The term "kalkulator" is transcribed as written.\n'
)


def test_collapses_a_character_loop():
    text, flags = guard.clean(DIGIT_LOOP)
    assert text == "Thought he could recognise the head of N12, 10"
    assert flags == ["loop"]


def test_collapses_a_phrase_loop_but_keeps_the_rest():
    text, flags = guard.clean("Jawaban: " + "energi kinetik adalah " * 20 + "\nSelesai.")
    assert text == "Jawaban: energi kinetik adalah \nSelesai."
    assert flags == ["loop"]


def test_strips_trailing_note_paragraph():
    text, flags = guard.clean(COMMENTARY)
    assert text == "Kenapa menurutmu itu tidak mungkin?\n\nGunakan kalkulator."
    assert flags == ["commentary"]


@pytest.mark.parametrize(
    "ok",
    [
        "1. Energi kinetik adalah energi gerak.\n2. ....................",  # dotted answer line
        "ha ha ha ha ha",
        "Note: jawaban ini ditulis ulang.",  # "Note:" at the start is the student's text
        "Catatan siswa\n\nnote that this line is not a label",
        "",
    ],
)
def test_leaves_normal_text_alone(ok):
    assert guard.clean(ok) == (ok, [])


class FakeInner:
    supports_extra_params = True

    def __init__(self, outputs):
        self.outputs = list(outputs)
        self.calls = []

    def transcribe(self, sample, extra_params=None):
        self.calls.append(extra_params)
        return self.outputs.pop(0)


def sample(kind="line"):
    return Sample(id="s1", image=Path("x.png"), text="ref", kind=kind)


def test_guarded_backend_retries_a_loop_with_repetition_penalty():
    inner = FakeInner([DIGIT_LOOP, "Thought he could recognise the head of N12."])
    backend = guard.GuardedBackend(inner)
    assert backend.transcribe(sample()) == "Thought he could recognise the head of N12."
    assert inner.calls == [None, guard.RETRY_PARAMS]
    assert backend.flags["s1"] == ["retried"]


def test_guarded_backend_collapses_when_retry_still_loops():
    inner = FakeInner([DIGIT_LOOP, DIGIT_LOOP])
    backend = guard.GuardedBackend(inner)
    assert backend.transcribe(sample()) == "Thought he could recognise the head of N12, 10"
    assert backend.flags["s1"] == ["retried", "loop"]


def test_guarded_backend_does_not_retry_for_commentary_only():
    inner = FakeInner([COMMENTARY])
    backend = guard.GuardedBackend(inner)
    backend.transcribe(sample())
    assert inner.calls == [None]
    assert backend.flags["s1"] == ["commentary"]


def test_max_tokens_follow_sample_kind(monkeypatch):
    from ocr_eval.backends import OpenAICompatibleBackend

    sent = {}

    class FakeCompletions:
        def create(self, **kwargs):
            sent.update(kwargs)
            msg = type("M", (), {"content": "ok"})
            return type("R", (), {"choices": [type("C", (), {"message": msg})]})

    backend = OpenAICompatibleBackend.__new__(OpenAICompatibleBackend)
    backend.client = type("Cl", (), {"chat": type("Ch", (), {"completions": FakeCompletions()})})
    backend.model, backend.prompt, backend.params = "m", "", {"temperature": 0.0}
    monkeypatch.setattr("ocr_eval.backends.image_data_url", lambda p: "data:image/png;base64,")

    backend.transcribe(sample("line"))
    assert sent["max_tokens"] == 256
    backend.transcribe(sample("page"), extra_params=guard.RETRY_PARAMS)
    assert sent["max_tokens"] == 4096
    assert sent["extra_body"] == {"repetition_penalty": 1.1}

    # The retry must not drop the preset's own extra_body (e.g. reasoning switched off).
    backend.params = {"extra_body": {"reasoning": {"enabled": False}}}
    backend.transcribe(sample("page"), extra_params=guard.RETRY_PARAMS)
    assert sent["extra_body"] == {"reasoning": {"enabled": False}, "repetition_penalty": 1.1}
