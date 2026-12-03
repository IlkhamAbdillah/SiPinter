import io
import json

import pytest
from PIL import Image

from ocr_eval.dataset import load_samples
from ocr_eval.fetch_public import PUBLIC_SETS, reservoir_sample, rows_to_eval_set


def png_bytes(color: str = "white") -> dict:
    buf = io.BytesIO()
    Image.new("RGB", (40, 10), color).save(buf, format="PNG")
    return {"bytes": buf.getvalue(), "path": None}


def openhand_rows():
    rows = []
    for i in range(20):
        rows.append({
            "image": png_bytes(),
            "text": f"kalimat nomor {i}",
            "language": "ind" if i % 2 == 0 else "eng",
            "writer_id": i,
            "source": "tatoeba",
        })
    rows.append({"image": png_bytes(), "text": "  ", "language": "ind", "writer_id": 99})
    return rows


def test_reservoir_sample_is_deterministic_and_ordered():
    rows = [{"i": i} for i in range(100)]
    a = reservoir_sample(iter(rows), 10, seed=3)
    b = reservoir_sample(iter(rows), 10, seed=3)
    assert a == b
    assert len(a) == 10
    assert [r["i"] for r in a] == sorted(r["i"] for r in a)
    assert reservoir_sample(iter(rows), 10, seed=4) != a


def test_reservoir_sample_smaller_stream_keeps_everything():
    assert reservoir_sample(iter([{"i": 1}, {"i": 2}]), 5, seed=0) == [{"i": 1}, {"i": 2}]


def test_openhand_set_filters_language_and_loads(tmp_path):
    out = tmp_path / "openhand-ind"
    written = rows_to_eval_set(openhand_rows(), out, "openhand-ind", PUBLIC_SETS["openhand-ind"], n=5)
    assert written == 5

    samples = load_samples(out)
    assert len(samples) == 5
    assert all(s.labeled and s.kind == "region" for s in samples)
    # Only even (Indonesian) rows, and never the blank-text row.
    numbers = [int(s.text.split()[-1]) for s in samples]
    assert all(n % 2 == 0 for n in numbers)
    assert all(s.writer == f"openhand-w{n:03d}" for s, n in zip(samples, numbers))

    multi = [{"image": png_bytes(), "text": "Siapa lagi\\nkalau bukan kita?", "language": "ind", "writer_id": 1}]
    rows_to_eval_set(multi, tmp_path / "multi", "m", PUBLIC_SETS["openhand-ind"], n=1)
    assert load_samples(tmp_path / "multi")[0].text == "Siapa lagi\nkalau bukan kita?"

    source = json.loads((out / "source.json").read_text(encoding="utf-8"))
    assert source["license"] == "CC BY 4.0"
    assert "Toon Beerten" in source["attribution"]


def test_records_only_contain_eval_fields(tmp_path):
    out = tmp_path / "iam"
    rows = [{"image": Image.new("L", (30, 8)), "text": "A MOVE to stop", "id": "a01-000u-00"}]
    rows_to_eval_set(rows, out, "iam-line", PUBLIC_SETS["iam-line"], n=10)

    record = json.loads((out / "labels.jsonl").read_text(encoding="utf-8").strip())
    assert set(record) == {"id", "image", "text", "kind", "writer"}
    assert record["id"] == "iam-line-0001"
    assert record["kind"] == "line"
    assert record["writer"] is None
    with Image.open(out / record["image"]) as im:
        assert im.mode == "RGB"


def test_refuses_to_overwrite(tmp_path):
    spec = PUBLIC_SETS["openhand-ind"]
    rows_to_eval_set(openhand_rows(), tmp_path, "x", spec, n=2)
    with pytest.raises(FileExistsError):
        rows_to_eval_set(openhand_rows(), tmp_path, "x", spec, n=2)


def test_detokenize_iam():
    from ocr_eval.fetch_public import detokenize_iam

    assert detokenize_iam("the lounge or return to his bedroom .") == "the lounge or return to his bedroom."
    assert detokenize_iam("\" Maybe you don't know about Appleton , \" he said") == "\"Maybe you don't know about Appleton,\" he said"
    assert detokenize_iam("( see below ) ; ok") == "(see below); ok"
    assert detokenize_iam("\" Maybe you know Appleton ,") == "\"Maybe you know Appleton,"
    assert detokenize_iam("and so it ended . \"") == "and so it ended.\""
