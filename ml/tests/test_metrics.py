import pytest

from ocr_eval import metrics
from ocr_eval.metrics import char_errors, edit_distance, normalize, rate, to_plain_text, word_errors


def test_edit_distance_strings_and_tokens():
    assert edit_distance("kitten", "sitting") == 3
    assert edit_distance("", "abc") == 3
    assert edit_distance(["a", "b", "c"], ["a", "c"]) == 1


def test_pure_python_fallback_matches(monkeypatch):
    monkeypatch.setattr(metrics, "_rf_levenshtein", None)
    assert edit_distance("kitten", "sitting") == 3
    assert edit_distance("abc", "") == 3
    assert edit_distance(["x", "y"], ["y", "x"]) == 2


def test_normalize_modes():
    assert normalize("  Fotosintesis\nadalah   proses. ") == "Fotosintesis adalah proses."
    assert normalize("Fotosintesis, ADALAH proses!", "loose") == "fotosintesis adalah proses"
    with pytest.raises(ValueError):
        normalize("x", "bogus")


def test_unreadable_marker_removed_from_reference():
    edits, length = char_errors("sel [?] tumbuhan", "sel tumbuhan")
    assert (edits, length) == (0, len("sel tumbuhan"))


def test_case_counts_only_in_strict():
    assert char_errors("Air", "air", "strict")[0] == 1
    assert char_errors("Air", "air", "loose")[0] == 0


def test_word_errors():
    assert word_errors("energi kinetik benda", "energi kinetis benda") == (1, 3)


def test_markdown_and_html_stripped():
    raw = "## Jawaban\n**Energi** adalah <b>kemampuan</b> &amp; usaha\n```\n"
    assert normalize(to_plain_text(raw)) == "Jawaban Energi adalah kemampuan & usaha"


def test_rate_edge_cases():
    assert rate(0, 0) == 0.0
    assert rate(3, 0) == 1.0
    assert rate(1, 4) == 0.25
