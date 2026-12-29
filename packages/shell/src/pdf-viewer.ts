interface PdfArticle {
  url: string;
  title: string;
  text: string;
}

interface TsumugiPdfApi {
  document(): Promise<PdfArticle>;
}

const api = (window as unknown as Window & { tsumugiPdf: TsumugiPdfApi }).tsumugiPdf;
const titleNode = document.querySelector("#pdf-title");
const bodyNode = document.querySelector("#pdf-body");

if (!(titleNode instanceof HTMLElement) || !(bodyNode instanceof HTMLElement)) {
  throw new Error("pdf viewer markup is missing");
}

const title = titleNode;
const body = bodyNode;

void api
  .document()
  .then((article) => {
    document.title = article.title || "PDF";
    title.textContent = article.title || "PDF";
    body.replaceChildren();
    const paragraphs = article.text
      .split(/\n{2,}/)
      .map((part) => part.trim())
      .filter(Boolean);
    if (paragraphs.length === 0) {
      const empty = document.createElement("p");
      empty.className = "empty";
      empty.textContent = "この PDF から文字を取り出せませんでした";
      body.append(empty);
    } else {
      for (const paragraph of paragraphs) {
        const node = document.createElement("p");
        node.textContent = paragraph;
        body.append(node);
      }
    }
    (window as unknown as Window & { __tsumugiPdfReady?: boolean }).__tsumugiPdfReady = true;
  })
  .catch(() => {
    title.textContent = "PDF";
    body.replaceChildren();
    const empty = document.createElement("p");
    empty.className = "empty";
    empty.textContent = "この PDF から文字を取り出せませんでした";
    body.append(empty);
    (window as unknown as Window & { __tsumugiPdfReady?: boolean }).__tsumugiPdfReady = true;
  });
