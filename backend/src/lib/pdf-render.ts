import { createCanvas } from "@napi-rs/canvas";
import { readFile } from "node:fs/promises";
import { getDocument, type PDFPageProxy } from "pdfjs-dist/legacy/build/pdf.mjs";

type RenderParameters = Parameters<PDFPageProxy["render"]>[0];

/**
 * Renders PDF pages to images for a vision model ("screenshots" of a scanned answer sheet).
 * Pure JavaScript/prebuilt binaries (pdf.js + @napi-rs/canvas), so it needs no system packages
 * in development, CI or the Alpine image.
 */

export type ImageFormat = "png" | "jpeg";

export type RenderedPage = {
  pageNumber: number;
  mime: "image/png" | "image/jpeg";
  data: Buffer;
  width: number;
  height: number;
};

export type RenderOptions = {
  /** Resolution of the rendered image. Scans are usually 150–300 DPI; 150 is enough for handwriting. */
  dpi?: number;
  /** A sheet with more pages is rejected instead of rendered (cost and time guard). */
  maxPages?: number;
  format?: ImageFormat;
  /** 0–100, only for JPEG. */
  jpegQuality?: number;
  /** Upper bound on width × height per page; larger pages are scaled down to fit. */
  maxPixels?: number;
};

export type PdfRenderErrorCode = "PDF_INVALID" | "PDF_TOO_MANY_PAGES" | "PDF_RENDER_FAILED";

export class PdfRenderError extends Error {
  constructor(
    readonly code: PdfRenderErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "PdfRenderError";
  }
}

const POINTS_PER_INCH = 72;

export async function renderPdfPages(pdf: Uint8Array, options: RenderOptions = {}): Promise<RenderedPage[]> {
  const { dpi = 150, maxPages = 20, format = "jpeg", jpegQuality = 85, maxPixels = 6_000_000 } = options;

  // pdf.js may detach the buffer it is given, so it gets its own copy.
  const task = getDocument({
    data: new Uint8Array(pdf),
    useSystemFonts: false,
    verbosity: 0,
  });
  try {
    let document;
    try {
      document = await task.promise;
    } catch {
      throw new PdfRenderError("PDF_INVALID", "The file could not be read as a PDF");
    }
    if (document.numPages > maxPages) {
      throw new PdfRenderError("PDF_TOO_MANY_PAGES", `The PDF has ${document.numPages} pages; at most ${maxPages} are allowed`);
    }

    const pages: RenderedPage[] = [];
    for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
      try {
        const page = await document.getPage(pageNumber);
        const base = page.getViewport({ scale: 1 });
        let scale = dpi / POINTS_PER_INCH;
        const pixels = base.width * scale * base.height * scale;
        if (pixels > maxPixels) scale *= Math.sqrt(maxPixels / pixels);
        const viewport = page.getViewport({ scale });

        const canvas = createCanvas(Math.max(1, Math.ceil(viewport.width)), Math.max(1, Math.ceil(viewport.height)));
        const context = canvas.getContext("2d");
        // Transparent areas would turn black in JPEG.
        context.fillStyle = "#ffffff";
        context.fillRect(0, 0, canvas.width, canvas.height);
        await page.render({
          canvas: canvas as unknown as RenderParameters["canvas"],
          canvasContext: context as unknown as RenderParameters["canvasContext"],
          viewport,
        }).promise;
        page.cleanup();

        const data = format === "png" ? await canvas.encode("png") : await canvas.encode("jpeg", jpegQuality);
        pages.push({
          pageNumber,
          mime: format === "png" ? "image/png" : "image/jpeg",
          data,
          width: canvas.width,
          height: canvas.height,
        });
      } catch (error) {
        if (error instanceof PdfRenderError) throw error;
        throw new PdfRenderError("PDF_RENDER_FAILED", `Page ${pageNumber} could not be rendered`);
      }
    }
    return pages;
  } finally {
    await task.destroy();
  }
}

/**
 * True when pdf.js can open the file and read its page tree. Used at upload time, so a damaged
 * PDF that merely starts with `%PDF-` is refused at once instead of failing later in grading.
 */
export async function isReadablePdf(filePath: string): Promise<boolean> {
  const task = getDocument({ data: new Uint8Array(await readFile(filePath)), useSystemFonts: false, verbosity: 0 });
  try {
    const document = await task.promise;
    if (document.numPages < 1) return false;
    for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
      const page = await document.getPage(pageNumber);
      page.cleanup();
    }
    return true;
  } catch {
    return false;
  } finally {
    await task.destroy();
  }
}
