import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";

export interface PdfArticle {
  url: string;
  title: string;
  text: string;
}

export function isPdfUrl(url: string): boolean {
  try {
    return new URL(url).pathname.toLowerCase().endsWith(".pdf");
  } catch {
    return false;
  }
}

export function isPdfViewerUrl(url: string): boolean {
  try {
    return path.basename(new URL(url).pathname) === "pdf.html";
  } catch {
    return false;
  }
}

export function pdfSourceFromViewerUrl(url: string): string | undefined {
  if (!isPdfViewerUrl(url)) return undefined;
  try {
    const source = new URL(url).searchParams.get("src");
    return source || undefined;
  } catch {
    return undefined;
  }
}

export async function readPdfBytes(url: string): Promise<Uint8Array> {
  const parsed = new URL(url);
  if (parsed.protocol === "file:") {
    return new Uint8Array(await readFile(fileURLToPath(parsed)));
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("unsupported pdf url");
  }
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`pdf ${response.status}`);
  }
  return new Uint8Array(await response.arrayBuffer());
}

export async function extractPdfArticle(url: string, bytes: Uint8Array): Promise<PdfArticle> {
  const pdf = await getDocument({
    data: bytes,
    useSystemFonts: true,
  }).promise;
  const pages: string[] = [];
  for (let index = 1; index <= pdf.numPages; index += 1) {
    const page = await pdf.getPage(index);
    const content = await page.getTextContent();
    const line = content.items
      .map((item) => ("str" in item ? item.str : ""))
      .join(" ")
      .replace(/\s+/g, " ")
      .trim();
    if (line) pages.push(line);
  }
  const metadata = await pdf.getMetadata().catch(() => undefined);
  const metaTitle =
    metadata && typeof metadata.info === "object" && metadata.info && "Title" in metadata.info
      ? String(metadata.info.Title ?? "").trim()
      : "";
  return {
    url,
    title: metaTitle || titleFromUrl(url),
    text: pages.join("\n\n"),
  };
}

function titleFromUrl(url: string): string {
  try {
    const parsed = new URL(url);
    const base = path.basename(parsed.pathname);
    return base || parsed.hostname || "PDF";
  } catch {
    return "PDF";
  }
}
