"""Turn scanned answer-sheet PDFs into an evaluation folder ready for labeling.

    python -m ocr_eval.prepare --pdf-dir raw/uts-if101 --prefix uts-if101 --out data/eval

For every PDF page this writes ``images/<id>.png`` and adds a line with an empty
``text`` to ``labels.jsonl``; fill in the text by hand afterwards.

IDs are anonymous (``<prefix>-<doc number>-p<page>``) because scan filenames
often contain a NIM or a name. The link back to the original file is kept in
``id_map.csv``, which stays on your machine (``ml/data/`` is git-ignored).
"""

from __future__ import annotations

import argparse
import csv
import json
import sys
from pathlib import Path


def existing_ids(labels: Path) -> set[str]:
    if not labels.is_file():
        return set()
    with labels.open(encoding="utf-8") as f:
        return {json.loads(line)["id"] for line in f if line.strip()}


def next_doc_number(id_map: Path, prefix: str) -> tuple[int, set[str]]:
    """Continue numbering after documents already prepared with this prefix."""
    done: set[str] = set()
    highest = 0
    if id_map.is_file():
        with id_map.open(encoding="utf-8", newline="") as f:
            for row in csv.DictReader(f):
                if row["prefix"] == prefix:
                    done.add(row["source"])
                    highest = max(highest, int(row["doc"]))
    return highest + 1, done


def prepare(pdf_dir: Path, out: Path, prefix: str, dpi: int = 200) -> int:
    import pypdfium2 as pdfium

    images = out / "images"
    images.mkdir(parents=True, exist_ok=True)
    labels = out / "labels.jsonl"
    id_map = out / "id_map.csv"

    known = existing_ids(labels)
    doc, done_sources = next_doc_number(id_map, prefix)
    new_map = not id_map.is_file()
    added = 0

    with labels.open("a", encoding="utf-8") as lf, id_map.open("a", encoding="utf-8", newline="") as mf:
        writer = csv.writer(mf)
        if new_map:
            writer.writerow(["prefix", "doc", "source"])
        for pdf_path in sorted(pdf_dir.glob("*.pdf")):
            if pdf_path.name in done_sources:
                print(f"skip (already prepared): {pdf_path.name}")
                continue
            pdf = pdfium.PdfDocument(str(pdf_path))
            try:
                for page_index in range(len(pdf)):
                    sample_id = f"{prefix}-{doc:03d}-p{page_index + 1}"
                    if sample_id in known:
                        continue
                    pil = pdf[page_index].render(scale=dpi / 72).to_pil()
                    pil.save(images / f"{sample_id}.png")
                    record = {"id": sample_id, "image": f"images/{sample_id}.png", "text": "",
                              "kind": "page", "writer": f"{prefix}-w{doc:03d}"}
                    lf.write(json.dumps(record, ensure_ascii=False) + "\n")
                    added += 1
            finally:
                pdf.close()
            writer.writerow([prefix, doc, pdf_path.name])
            print(f"{pdf_path.name} -> {prefix}-{doc:03d}")
            doc += 1
    return added


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--pdf-dir", type=Path, required=True, help="folder of scanned PDFs")
    p.add_argument("--prefix", required=True, help="e.g. uts-if101 (course + exam, no personal data)")
    p.add_argument("--out", type=Path, default=Path("data/eval"))
    p.add_argument("--dpi", type=int, default=200)
    args = p.parse_args(argv)
    if not args.pdf_dir.is_dir():
        print(f"not a folder: {args.pdf_dir}", file=sys.stderr)
        return 1
    added = prepare(args.pdf_dir, args.out, args.prefix, args.dpi)
    print(f"Added {added} page(s). Now fill in 'text' in {args.out / 'labels.jsonl'}.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
