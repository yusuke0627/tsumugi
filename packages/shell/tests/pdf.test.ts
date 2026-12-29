import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { extractPdfArticle, isPdfUrl, isPdfViewerUrl, pdfSourceFromViewerUrl } from "../src/pdf.js";

const fixture = path.join(path.dirname(fileURLToPath(import.meta.url)), "../fixtures/sample.pdf");

describe("pdf urls", () => {
  it("detects PDF addresses and the quiet viewer", () => {
    expect(isPdfUrl("https://arxiv.org/pdf/1706.03762.pdf")).toBe(true);
    expect(isPdfUrl("file:///tmp/sample.pdf")).toBe(true);
    expect(isPdfUrl("https://en.wikipedia.org/wiki/Reading")).toBe(false);
    expect(isPdfViewerUrl("file:///app/dist/pdf.html?src=file%3A%2F%2F%2Ftmp%2Fsample.pdf")).toBe(true);
    expect(pdfSourceFromViewerUrl("file:///app/dist/pdf.html?src=file%3A%2F%2F%2Ftmp%2Fsample.pdf")).toBe(
      "file:///tmp/sample.pdf",
    );
  });
});

describe("extractPdfArticle", () => {
  it("reads selectable article text from a PDF", async () => {
    const article = await extractPdfArticle("file:///tmp/sample.pdf", new Uint8Array(await readFile(fixture)));
    expect(article.title).toBe("sample.pdf");
    expect(article.text).toContain("Comprehension");
    expect(article.text.length).toBeGreaterThan(80);
  });
});
