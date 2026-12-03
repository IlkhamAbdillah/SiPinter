"""Generate the demo exam offered for download on the "Daftar Ujian" page.

    .venv\\Scripts\\python demo\\make_demo_files.py        (from ml/, needs Pillow and Windows fonts)

Writes to frontend/public/demo/:
    demosipinter_soal.pdf    question paper
    demosipinter_kunci.csv   answer key (same format as the app's template)
    demosipinter.zip         answer sheets demosipinter_<NIM>.pdf

Everything is made up: no student data. The "handwriting" is a font with noise, so it is easier to
read than a real scan. Use sheets written by the team to judge OCR quality.
"""

from __future__ import annotations

import csv
import io
import random
import textwrap
import zipfile
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

CODE = "demosipinter"
OUT = Path(__file__).resolve().parents[2] / "frontend" / "public" / "demo"
FONTS = Path("C:/Windows/Fonts")
PAGE = (1240, 1754)  # A4 at 150 dpi
MARGIN = 110

# number, type, question, key, points, keywords, choices
QUESTIONS = [
    (1, "pilgan", "Perintah SQL untuk mengambil data dari tabel adalah ...", "B", "1", "",
     ["INSERT", "SELECT", "UPDATE", "DELETE", "CREATE"]),
    (2, "pilgan", "Kolom yang mengidentifikasi setiap baris secara unik disebut ...", "A", "1", "",
     ["Primary key", "Foreign key", "Index", "View", "Trigger"]),
    (3, "pilgan", "Struktur data yang menerapkan prinsip FIFO adalah ...", "D", "1", "",
     ["Stack", "Tree", "Graph", "Queue", "Heap"]),
    (4, "isian", "Apa kepanjangan dari SQL?", "Structured Query Language", "2", "structured, query, language", None),
    (5, "uraian", "Jelaskan perbedaan primary key dan foreign key.",
     "Primary key mengidentifikasi setiap baris secara unik di tabelnya sendiri dan tidak boleh kosong, sedangkan "
     "foreign key adalah kolom yang merujuk ke primary key tabel lain untuk membentuk relasi.",
     "5", "unik, merujuk, tabel lain, relasi", None),
    (6, "uraian", "Apa tujuan normalisasi basis data?",
     "Normalisasi bertujuan mengurangi redundansi data dan mencegah anomali saat insert, update, dan delete.",
     "5", "redundansi, anomali", None),
]

# NIM -> (font, size, pages). A page is a list of answers or continuation lines.
SHEETS = {
    "01": ("Inkfree.ttf", 46, [[
        "1. B", "2. A", "3. D", "4. Structured Query Language",
        "5. Primary key itu kolom yang unik untuk tiap baris dan tidak boleh kosong. Foreign key menunjuk ke "
        "primary key tabel lain supaya tabelnya berelasi.",
        "6. Supaya data tidak redundan dan tidak terjadi anomali saat insert, update, delete.",
    ]]),
    # The essay goes on over the page break.
    "02": ("segoepr.ttf", 36, [
        ["1. B", "2. C", "3. D", "4. structured query languange",
         "5. Primary key adalah kolom unik yang membedakan setiap baris"],
        ["sedangkan foreign key adalah kolom biasa di tabel.", "6. Agar data yang sama tidak disimpan berulang kali."],
    ]),
    "03": ("LHANDW.TTF", 40, [[
        "1. A", "2. A", "3. A", "4. Simple Query List",
        "5. Primary key dan foreign key sama saja, dua-duanya untuk mengunci tabel.",
        # 6 is left blank on purpose.
    ]]),
}


def write_question_paper() -> None:
    title = ImageFont.truetype(str(FONTS / "arialbd.ttf"), 40)
    body = ImageFont.truetype(str(FONTS / "arial.ttf"), 28)
    page = Image.new("RGB", PAGE, "white")
    draw = ImageDraw.Draw(page)
    y = MARGIN
    draw.text((MARGIN, y), "Ujian Demo SiPinter: Basis Data", font=title, fill="black")
    y += 80
    draw.text((MARGIN, y), "Tulis nomor soal di depan setiap jawaban.", font=body, fill="black")
    y += 80
    for number, _, text, _, points, _, choices in QUESTIONS:
        for line in textwrap.wrap(f"{number}. {text} (bobot {points})", 70):
            draw.text((MARGIN, y), line, font=body, fill="black")
            y += 42
        for letter, choice in zip("ABCDE", choices or []):
            draw.text((MARGIN + 50, y), f"{letter}. {choice}", font=body, fill="black")
            y += 40
        y += 26
    page.save(OUT / f"{CODE}_soal.pdf", resolution=150)


def write_answer_key() -> None:
    buffer = io.StringIO(newline="")
    writer = csv.writer(buffer, delimiter=";", lineterminator="\r\n")
    writer.writerow(["nomor", "tipe", "pertanyaan", "kunci_jawaban", "bobot", "kata_kunci"])
    for number, kind, text, key, points, keywords, choices in QUESTIONS:
        options = " " + " ".join(f"{letter}. {choice}" for letter, choice in zip("ABCDE", choices)) if choices else ""
        writer.writerow([number, kind, text + options, key, points, keywords])
    # BOM so Excel reads it as UTF-8, like the app's own template.
    (OUT / f"{CODE}_kunci.csv").write_bytes(("\ufeff" + buffer.getvalue()).encode("utf-8"))


def handwritten_page(nim: str, font_name: str, size: int, answers: list[str], first: bool, rng: random.Random) -> Image.Image:
    font = ImageFont.truetype(str(FONTS / font_name), size)
    page = Image.new("RGB", PAGE, (252, 251, 246))
    draw = ImageDraw.Draw(page)
    step = int(size * 1.7)
    for y in range(MARGIN + step, PAGE[1] - MARGIN, step):
        draw.line([(MARGIN - 30, y), (PAGE[0] - MARGIN + 30, y)], fill=(205, 215, 228), width=2)

    lines = [f"NIM: {nim}    Nama: Mahasiswa {nim}", ""] if first else []
    width = PAGE[0] - 2 * MARGIN
    for answer in answers:
        current = ""
        for word in answer.split():
            if current and draw.textlength(f"{current} {word}", font=font) > width:
                lines.append(current)
                current = word
            else:
                current = f"{current} {word}".strip()
        lines += [current, ""]
    for index, line in enumerate(lines):
        x = MARGIN + rng.randint(-6, 6)
        y = MARGIN + step * (index + 1) - int(size * 1.15) + rng.randint(-4, 4)
        draw.text((x, y), line, font=font, fill=(28, 38, 92))
    page = page.rotate(rng.uniform(-0.8, 0.8), resample=Image.Resampling.BICUBIC, fillcolor=(252, 251, 246))
    return page.filter(ImageFilter.GaussianBlur(0.6))


def write_answer_sheets() -> None:
    rng = random.Random(7)
    with zipfile.ZipFile(OUT / f"{CODE}.zip", "w", zipfile.ZIP_DEFLATED) as archive:
        for nim, (font_name, size, pages) in SHEETS.items():
            images = [
                handwritten_page(nim, font_name, size, answers, index == 0, rng) for index, answers in enumerate(pages)
            ]
            pdf = io.BytesIO()
            images[0].save(pdf, "PDF", save_all=True, append_images=images[1:], resolution=150)
            archive.writestr(f"{CODE}_{nim}.pdf", pdf.getvalue())


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    write_question_paper()
    write_answer_key()
    write_answer_sheets()
    for path in sorted(OUT.iterdir()):
        print(f"{path.name:28} {path.stat().st_size / 1024:7.1f} KB")
