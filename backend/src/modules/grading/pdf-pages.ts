import { PDFiumLibrary } from "@hyzyla/pdfium";
import sharp from "sharp";
import { GradingError } from "./grading.errors.js";

/** An answer sheet is a handful of pages; more than this is the wrong file. */
export const MAX_PAGES = 20;
/** Long side in pixels: handwriting stays readable and one page fits a small model's context. */
const LONG_SIDE = 1400;
/** A4 at 144 dpi is 1684 px on the long side, slightly above LONG_SIDE. */
const RENDER_SCALE = 2;
/** Refuse absurd page sizes instead of allocating gigabytes (A0 is about 2400 x 3400 points). */
const MAX_PAGE_POINTS = 3500;

/** Renders every page of a PDF to a JPEG, in order. */
export async function pdfToImages(pdf: Buffer): Promise<Buffer[]> {
  const library = await PDFiumLibrary.init();
  try {
    const document = await library.loadDocument(pdf).catch(() => {
      throw new GradingError("PDF_UNREADABLE");
    });
    try {
      const count = document.getPageCount();
      if (count === 0) throw new GradingError("PDF_UNREADABLE");
      if (count > MAX_PAGES) throw new GradingError("PDF_TOO_MANY_PAGES");

      const images: Buffer[] = [];
      for (let index = 0; index < count; index++) {
        const page = document.getPage(index);
        const size = page.getOriginalSize();
        const longest = Math.max(size.originalWidth, size.originalHeight);
        if (longest > MAX_PAGE_POINTS) throw new GradingError("PDF_UNREADABLE");
        const { data } = await page.render({
          scale: RENDER_SCALE,
          render: async ({ data: pixels, width, height }) =>
            sharp(pixels, { raw: { width, height, channels: 4 } })
              .flatten({ background: "#ffffff" })
              .resize({ width: LONG_SIDE, height: LONG_SIDE, fit: "inside", withoutEnlargement: true })
              .jpeg({ quality: 85 })
              .toBuffer(),
        });
        images.push(Buffer.from(data));
      }
      return images;
    } finally {
      document.destroy();
    }
  } finally {
    library.destroy();
  }
}
