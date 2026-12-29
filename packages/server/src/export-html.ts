import type { StudyCard, StudyExample, StudyPack } from "@tsumugi/core";

export function renderStudyPackHtml(pack: StudyPack): string {
  const cards = pack.cards.map(renderCard).join("\n");
  const body =
    pack.cards.length === 0
      ? `<p class="empty">まだカードがありません。</p>`
      : `<ol class="cards">\n${cards}\n</ol>`;

  return `<!DOCTYPE html>
<html lang="ja">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>教材パック</title>
    <style>
      :root { color-scheme: light; }
      body {
        margin: 0 auto;
        max-width: 42rem;
        padding: 1.5rem 1.25rem 3rem;
        font-family: "Hiragino Sans", "Noto Sans JP", sans-serif;
        line-height: 1.6;
        color: #1b1b1b;
        background: #f7f4ee;
      }
      h1 { font-size: 1.5rem; margin: 0 0 0.5rem; }
      .meta { color: #555; margin: 0 0 1.5rem; }
      .cards { list-style: none; padding: 0; margin: 0; display: grid; gap: 1rem; }
      .card {
        background: #fff;
        border: 1px solid #ddd4c6;
        border-radius: 0.75rem;
        padding: 1rem 1.1rem;
      }
      .lemma { font-size: 1.25rem; margin: 0 0 0.35rem; }
      .translation { margin: 0 0 0.35rem; }
      .count { margin: 0 0 0.75rem; color: #444; }
      .examples { margin: 0; padding-left: 1.2rem; }
      .examples li { margin: 0.35rem 0; }
      .empty { margin: 0; }
    </style>
  </head>
  <body>
    <h1>教材パック</h1>
    <p class="meta">カード ${pack.cards.length} 枚 · 記事 ${pack.articleCount} 件 · 翻訳 ${pack.lookupCount} 回</p>
    ${body}
  </body>
</html>
`;
}

function renderCard(card: StudyCard): string {
  const examples = card.examples.map(renderExample).join("\n");
  const exampleBlock =
    card.examples.length === 0
      ? `<p class="examples">例文はありません。</p>`
      : `<ol class="examples">\n${examples}\n        </ol>`;

  return `      <li class="card">
        <h2 class="lemma">${escapeHtml(card.lemma)}</h2>
        <p class="translation">${escapeHtml(card.translation)}</p>
        <p class="count">lookup ${card.lookupCount} 回</p>
        ${exampleBlock}
      </li>`;
}

function renderExample(example: StudyExample): string {
  return `          <li>${escapeHtml(example.context)}</li>`;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}
