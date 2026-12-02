import json
from pathlib import Path

import pytest

from ocr_eval import compare, run
from ocr_eval.backends import PredictionsFileBackend
from ocr_eval.dataset import load_samples


def make_eval_set(tmp_path: Path, records: list[dict]) -> Path:
    data = tmp_path / "eval"
    (data / "images").mkdir(parents=True)
    with (data / "labels.jsonl").open("w", encoding="utf-8") as f:
        for rec in records:
            (data / rec["image"]).write_bytes(b"\x89PNG fake")
            f.write(json.dumps(rec) + "\n")
    return data


RECORDS = [
    {"id": "a", "image": "images/a.png", "text": "energi kinetik", "kind": "page"},
    {"id": "b", "image": "images/b.png", "text": "fotosintesis", "kind": "line", "writer": "w1"},
    {"id": "c", "image": "images/c.png", "text": ""},
]


def test_load_samples_validates(tmp_path):
    data = make_eval_set(tmp_path, RECORDS)
    samples = load_samples(data)
    assert [s.id for s in samples] == ["a", "b", "c"]
    assert [s.labeled for s in samples] == [True, True, False]
    assert samples[1].writer == "w1"


@pytest.mark.parametrize(
    "bad, message",
    [
        ({"id": "z", "image": "images/a.png"}, "missing field 'text'"),
        ({"id": "z", "image": "images/missing.png", "text": "x"}, "image not found"),
        ({"id": "z", "image": "images/a.png", "text": "x", "kind": "essay"}, "kind must be"),
    ],
)
def test_load_samples_rejects_bad_records(tmp_path, bad, message):
    data = make_eval_set(tmp_path, [RECORDS[0]])
    with (data / "labels.jsonl").open("a", encoding="utf-8") as f:
        f.write(json.dumps(bad) + "\n")
    with pytest.raises(ValueError, match=message):
        load_samples(data)


def test_duplicate_ids_rejected(tmp_path):
    data = make_eval_set(tmp_path, [RECORDS[0], RECORDS[0]])
    with pytest.raises(ValueError, match="duplicate id"):
        load_samples(data)


class FakeBackend:
    def __init__(self, outputs):
        self.outputs = outputs

    def transcribe(self, sample):
        value = self.outputs[sample.id]
        if isinstance(value, Exception):
            raise value
        return value


def test_evaluate_and_summarize(tmp_path):
    samples = [s for s in load_samples(make_eval_set(tmp_path, RECORDS)) if s.labeled]
    backend = FakeBackend({"a": "**energi** kinetis", "b": TimeoutError("server busy")})
    out = tmp_path / "predictions.jsonl"

    rows, wall = run.evaluate(samples, backend, concurrency=2, out_file=out)

    assert [r["id"] for r in rows] == ["a", "b"]
    assert rows[0]["cer_strict"] == round(1 / len("energi kinetik"), 4)  # markdown stripped, k->s
    assert rows[1]["error"].startswith("TimeoutError") and rows[1]["cer_strict"] == 1.0
    assert len(out.read_text(encoding="utf-8").splitlines()) == 2

    summary = run.summarize(rows, wall_seconds=36.0, gpu_price_per_hour=0.8)
    total_chars = len("energi kinetik") + len("fotosintesis")
    assert summary["cer_strict"] == round((1 + len("fotosintesis")) / total_chars, 4)
    assert summary["n_errors"] == 1
    assert summary["cer_strict_by_kind"] == {"line": 1.0, "page": round(1 / 14, 4)}
    assert summary["samples_per_hour"] == 200
    assert summary["est_cost_per_1000"] == 4.0


def test_main_with_predictions_file_and_compare(tmp_path, capsys):
    data = make_eval_set(tmp_path, RECORDS)
    preds = tmp_path / "preds.jsonl"
    preds.write_text(
        json.dumps({"id": "a", "prediction": "energi kinetik"}) + "\n"
        + json.dumps({"id": "b", "prediction": "fotosintesis"}) + "\n",
        encoding="utf-8",
    )
    results = tmp_path / "results"
    code = run.main(["--model", "file", "--predictions-file", str(preds), "--data", str(data),
                     "--out", str(results), "--name", "perfect"])
    assert code == 0
    summary = json.loads(next(results.glob("perfect-*/summary.json")).read_text(encoding="utf-8"))
    assert summary["cer_strict"] == 0.0 and summary["n"] == 2
    assert "Skipping 1 unlabeled" in capsys.readouterr().out

    assert compare.main(["--results", str(results)]) == 0
    table = capsys.readouterr().out
    assert "| perfect | eval | 2 | 0.00% |" in table


def test_compare_latest_keeps_one_run_per_model_and_data_set(tmp_path, capsys):
    results = tmp_path / "results"
    runs = [
        ("m-1", "m", "data/iam-line", "2026-01-01T00:00:00", 0.5),
        ("m-2", "m", "data/iam-line", "2026-01-02T00:00:00", 0.4),
        ("m-3", "m", "data/openhand-ind", "2026-01-01T00:00:00", 0.3),
    ]
    for run_dir, name, data, created, cer in runs:
        (results / run_dir).mkdir(parents=True)
        (results / run_dir / "summary.json").write_text(
            json.dumps({"name": name, "data": data, "created": created, "cer_strict": cer}), encoding="utf-8"
        )

    latest = compare.load_summaries(results, latest_only=True)
    assert [(s["_data"], s["cer_strict"]) for s in latest] == [("iam-line", 0.4), ("openhand-ind", 0.3)]
    only_iam = compare.load_summaries(results, data="iam-line")
    assert {s["_dir"] for s in only_iam} == {"m-1", "m-2"}


def test_predictions_file_missing_id(tmp_path):
    preds = tmp_path / "p.jsonl"
    preds.write_text(json.dumps({"id": "x", "prediction": "y"}) + "\n", encoding="utf-8")
    samples = load_samples(make_eval_set(tmp_path, RECORDS[:1]))
    with pytest.raises(KeyError):
        PredictionsFileBackend(preds).transcribe(samples[0])
