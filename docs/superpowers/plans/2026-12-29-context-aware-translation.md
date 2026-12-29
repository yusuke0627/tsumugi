# Context-Aware Translation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 読書中の短い訳が、その文の語義に合うようにする。

**Architecture:** 初回は今までどおり語句だけを Chrome Translator → offscreen → 内蔵辞書で訳す。見直しが必要なときだけ前後文を使い、辞書で語義を選び、決まらなければ Prompt API、それも無理なら初回訳を返す。ポップオーバーと保存ログは、画面に出した短い訳を使う。

**Tech Stack:** TypeScript, Chrome MV3, Chrome Translator API, Chrome Prompt API (`LanguageModel`), Vitest, 既存の `@tsumugi/core` 正規化

**Spec:** `docs/superpowers/specs/2026-12-29-context-aware-translation-design.md`

## Global Constraints

- ポップオーバーは、選んだ語句の短い訳だけを出す
- まず今までどおり語句を訳し、見直しが必要なときだけ前後文を使う
- オンデバイス翻訳を優先する
- 学習データを外部サービスへ送らない
- 過去ログや `/v1/export` の訳を後から書き換えない
- サーバー、SQLite、`/v1/export` の形は変えない
- Chrome Translator API に context 引数は無い
- Prompt API の入出力言語は、少なくとも `en` と `ja` を指定する
- 確認は `npm run build && npm run typecheck && npm test`
- 会話、issue、PR は日本語。commit メッセージは英語。ブランチは `cursor/` で始める
- GitHub 操作は `yusuke0627` を使う
- コミットは、ユーザーが頼んだときだけ行う
- このマシンでは Node の default が無い。コマンドは `mise exec node@22.24.0 -- …` で実行する
- 実装前に `origin/main` を取り込む。作業ブランチは `cursor/context-aware-translation`

## Review Focus

- 前後文が空でも、見直し対象の1語は落ちずに初回訳か辞書訳を返すこと。Task 3 のテストで固定する
- Prompt API が文や長文を返したら採用せず、初回訳を残すこと。Task 4 のテストで固定する
- 辞書の手がかりが複数語義に同時に当たったら、辞書では決めずに次へ進むこと。Task 1 のテストで固定する
- 日本語選択がちょうど12文字なら見直し、13文字なら見直さないこと。Task 2 のテストで固定する
- Translator が無く辞書フォールバックになった1語でも、見直しが走ること。Task 5 のテストで固定する

## File Structure

- Modify: `packages/extension/src/dictionary.ts` … 1語義文字列と複数語義配列、見出し検索、既知の取り違え語
- Create: `packages/extension/src/review.ts` … 見直し判定、語義選択、訳の一致判定
- Create: `packages/extension/src/prompt.ts` … Prompt API で短い語義を聞く
- Modify: `packages/extension/src/translator.ts` … `TranslateRequest` に文脈を足し、`reviewTranslation` を出す
- Modify: `packages/extension/src/protocol.ts` … translate payload に文脈を足す
- Modify: `packages/extension/src/content.ts` … 翻訳前に文脈を取り、translate に渡す
- Modify: `packages/extension/src/background.ts` … 初回翻訳のあと `reviewTranslation` を呼ぶ
- Modify: `packages/extension/src/offscreen.ts` … 初回の語句翻訳はそのまま。文脈は受け取らなくてよい
- Create: `packages/extension/tests/review.test.ts` … 判定、辞書選択、見直し結果
- Modify: `packages/extension/tests/translator.test.ts` … 既存テストを壊さない。必要なら文脈なし呼び出しを残す
- Create: `packages/extension/tests/prompt.test.ts` … Prompt API の採用と却下

---

### Task 1: 複数語義の辞書

**Files:**
- Modify: `packages/extension/src/dictionary.ts`
- Create: `packages/extension/tests/review.test.ts`
- Test: `packages/extension/tests/translator.test.ts`

**Interfaces:**
- Consumes: `normalizeTerm` from `@tsumugi/core`
- Produces:
  - `export type Sense = { gloss: string; hints: string[] }`
  - `export type DictionaryEntry = string | Sense[]`
  - `export const EN_JA: Record<string, DictionaryEntry>`
  - `export const JA_EN: Record<string, DictionaryEntry>`
  - `export function lookupEntry(term: string, sourceLang: "en" | "ja"): DictionaryEntry | undefined`
  - `export function defaultGloss(entry: DictionaryEntry): string`
  - `export function pickSense(entry: DictionaryEntry, context: string): string | undefined`

- [ ] **Step 1: Write the failing test**

`packages/extension/tests/review.test.ts` に次を書く。

```ts
import { describe, expect, it } from "vitest";
import { defaultGloss, lookupEntry, pickSense } from "../src/dictionary.ts";

describe("dictionary senses", () => {
  it("picks 主要な for leading in leading guide", () => {
    const entry = lookupEntry("leading", "en");
    expect(entry).toBeDefined();
    expect(pickSense(entry!, "This is a leading guide to the topic.")).toBe("主要な");
  });

  it("picks a resolution sense for Health Resolutions", () => {
    const entry = lookupEntry("resolutions", "en");
    expect(entry).toBeDefined();
    expect(pickSense(entry!, "Health Resolutions for the new year")).toMatch(/決意|目標/);
  });

  it("returns 専門家 for experts", () => {
    const entry = lookupEntry("experts", "en");
    expect(entry).toBeDefined();
    expect(pickSense(entry!, "The experts agreed.")).toBe("専門家");
  });

  it("returns undefined when two senses match the same context", () => {
    const entry = [
      { gloss: "主要な", hints: ["guide"] },
      { gloss: "導く", hints: ["guide"] },
    ];
    expect(pickSense(entry, "leading guide")).toBeUndefined();
  });

  it("keeps a single-string entry as the default gloss", () => {
    const entry = lookupEntry("context", "en");
    expect(defaultGloss(entry!)).toBe("文脈");
    expect(pickSense(entry!, "in this context")).toBe("文脈");
  });

  it("looks up a Japanese headword", () => {
    const entry = lookupEntry("専門家", "ja");
    expect(entry).toBeDefined();
    expect(pickSense(entry!, "その専門家は同意した")).toMatch(/expert/);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `mise exec node@22.24.0 -- npx vitest run packages/extension/tests/review.test.ts`
Expected: FAIL。`lookupEntry` か `pickSense` が無い

- [ ] **Step 3: Implement dictionary lookup and sense picking**

`dictionary.ts` を `Record<string, DictionaryEntry>` にする。既存の文字列エントリはそのまま残す。読点区切りの `"捨てる、放棄する"` は1つの訳文のまま。

追加するエントリ:

- `comprehension: "理解"`
- `expert: "専門家"` は残す
- `experts: "専門家"`
- `leading`: `[{ gloss: "主要な", hints: ["guide", "role", "author", "cause"] }, { gloss: "導く", hints: [" to ", "into", "the way"] }]`
- `resolution` と `resolutions`: `[{ gloss: "決意", hints: ["health", "new year", "make"] }, { gloss: "解決", hints: ["conflict", "problem", "dispute"] }]`

`lookupEntry` は `normalizeTerm` した見出しで `EN_JA` または `JA_EN` を引く。
`defaultGloss` は文字列ならその文字列、配列なら先頭の `gloss`。
`pickSense` は文字列ならその文字列。配列なら、`context` に hint が含まれる語義を数える。ちょうど1語義だけ当たればその `gloss`。0件または2件以上なら `undefined`。
`JA_EN` は、各英語見出しのすべての `gloss` から日本語→英語を作る。同じ日本語が衝突したら、あとから書いた方でよい。
`LocalDictionaryBackend` の既存検索は `defaultGloss(lookupEntry(...))` を使う。既存の `translateEnglish` / `translateJapanese` が文字列前提なら、ここで合わせる。

- [ ] **Step 4: Run tests to verify they pass**

Run: `mise exec node@22.24.0 -- npx vitest run packages/extension/tests/review.test.ts packages/extension/tests/translator.test.ts`
Expected: PASS。既存の `context` → `文脈` と `strategy` のテストも通る

---

### Task 2: 見直し判定

**Files:**
- Create: `packages/extension/src/review.ts`
- Modify: `packages/extension/tests/review.test.ts`

**Interfaces:**
- Consumes: `detectLanguage` from `@tsumugi/core`
- Produces:
  - `export function needsReview(sourceText: string, translatedText: string, sourceLang: "en" | "ja"): boolean`
  - `export function translationsMatch(left: string, right: string): boolean`

- [ ] **Step 1: Write the failing test**

`review.test.ts` に追加する。

```ts
import { needsReview, translationsMatch } from "../src/review.ts";

describe("needsReview", () => {
  it("reviews an English single word", () => {
    expect(needsReview("leading", "リーディング", "en")).toBe(true);
  });

  it("reviews Japanese of 12 characters", () => {
    expect(needsReview("あいうえおかきくけこさし", "abcdefghijkl", "ja")).toBe(true);
  });

  it("does not review Japanese of 13 characters when the translation differs", () => {
    expect(needsReview("あいうえおかきくけこさしす", "something else", "ja")).toBe(false);
  });

  it("does not review a multi-word English selection when translated", () => {
    expect(needsReview("language acquisition", "言語習得", "en")).toBe(false);
  });

  it("reviews when the translation is empty or unchanged", () => {
    expect(needsReview("language acquisition", "language acquisition", "en")).toBe(true);
    expect(needsReview("leading", "", "en")).toBe(true);
  });

  it("reviews katakana-only Japanese for a Latin source", () => {
    expect(needsReview("leading", "リーディング", "en")).toBe(true);
  });
});

describe("translationsMatch", () => {
  it("matches after trim", () => {
    expect(translationsMatch(" 理解 ", "理解")).toBe(true);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `mise exec node@22.24.0 -- npx vitest run packages/extension/tests/review.test.ts`
Expected: FAIL。`needsReview` が無い

- [ ] **Step 3: Implement `needsReview` and `translationsMatch` in `packages/extension/src/review.ts`**

判定は仕様どおり。

- 訳が空、または trim 後に原文と同じ → true
- `sourceLang === "en"` かつ原文にラテン文字があり、訳がカタカナと長音・中点だけ → true
- 英語で、trim 後に空白が無く、`tokenizeEnglish` が1語 → true
- 日本語で、trim 後に空白が無く、文字数が12以下 → true
- それ以外 → false

`translationsMatch` は両方 trim して同じなら true。

- [ ] **Step 4: Run test to verify it passes**

Run: `mise exec node@22.24.0 -- npx vitest run packages/extension/tests/review.test.ts`
Expected: PASS

---

### Task 3: 辞書による見直し

**Files:**
- Modify: `packages/extension/src/translator.ts`
- Modify: `packages/extension/src/review.ts`
- Modify: `packages/extension/tests/review.test.ts`

**Interfaces:**
- Consumes: `lookupEntry`, `pickSense`, `needsReview`, `translationsMatch`
- Produces:
  - `TranslateRequest` に `contextBefore?: string` と `contextAfter?: string` を足す
  - `export async function reviewTranslation(initial: TranslateResult, request: TranslateRequest, askShortSense?: AskShortSense): Promise<TranslateResult>`
  - `export type AskShortSense = (input: { term: string; sentence: string; sourceLang: "en" | "ja"; targetLang: "en" | "ja" }) => Promise<string | undefined>`

- [ ] **Step 1: Write the failing test**

```ts
import { reviewTranslation } from "../src/translator.ts";

const translatorLeading = {
  text: "リーディング",
  sourceLang: "en" as const,
  targetLang: "ja" as const,
  backend: "chrome-translator" as const,
};

describe("reviewTranslation", () => {
  it("replaces リーディング with 主要な for leading guide", async () => {
    const result = await reviewTranslation(translatorLeading, {
      text: "leading",
      contextBefore: "This is a",
      contextAfter: "guide to the topic.",
    });
    expect(result.text).toBe("主要な");
  });

  it("replaces 解決策 with a resolution gloss for Health Resolutions", async () => {
    const result = await reviewTranslation(
      { text: "解決策", sourceLang: "en", targetLang: "ja", backend: "chrome-translator" },
      { text: "resolutions", contextBefore: "Health", contextAfter: "for the new year" },
    );
    expect(result.text).toMatch(/決意|目標/);
  });

  it("replaces 専門 with 専門家", async () => {
    const result = await reviewTranslation(
      { text: "専門", sourceLang: "en", targetLang: "ja", backend: "chrome-translator" },
      { text: "experts", contextBefore: "The", contextAfter: "agreed." },
    );
    expect(result.text).toBe("専門家");
  });

  it("keeps the translator text when it matches the dictionary gloss", async () => {
    const initial = { text: "理解", sourceLang: "en" as const, targetLang: "ja" as const, backend: "chrome-translator" as const };
    const result = await reviewTranslation(initial, {
      text: "comprehension",
      contextBefore: "Reading",
      contextAfter: "depends on practice.",
    });
    expect(result.text).toBe("理解");
    expect(result.backend).toBe("chrome-translator");
  });

  it("still returns a translation when context is empty", async () => {
    const result = await reviewTranslation(translatorLeading, { text: "leading" });
    expect(result.text.length).toBeGreaterThan(0);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `mise exec node@22.24.0 -- npx vitest run packages/extension/tests/review.test.ts`
Expected: FAIL。`reviewTranslation` が無い

- [ ] **Step 3: Implement `reviewTranslation`**

流れ:

1. `needsReview(request.text, initial.text, initial.sourceLang)` が false なら `initial` を返す
2. `sentence = [contextBefore, text, contextAfter].filter(Boolean).join(" ")`
3. `lookupEntry(request.text, initial.sourceLang)` があれば `pickSense(entry, sentence)`
4. 語義が取れたら、`translationsMatch(initial.text, sense)` なら `initial` を返す。違えば `{ ...initial, text: sense }`
5. 語義が取れなければ、この Task では `initial` を返す。Prompt API は Task 4 で足す

`leading` で文脈が空のときは、手がかりが当たらず `pickSense` が `undefined` になりうる。その場合は初回訳を返す。テストは「空でない訳が返る」ことだけ見る。

- [ ] **Step 4: Run test to verify it passes**

Run: `mise exec node@22.24.0 -- npx vitest run packages/extension/tests/review.test.ts packages/extension/tests/translator.test.ts`
Expected: PASS

---

### Task 4: Prompt API フォールバック

**Files:**
- Create: `packages/extension/src/prompt.ts`
- Create: `packages/extension/tests/prompt.test.ts`
- Modify: `packages/extension/src/translator.ts`
- Modify: `packages/extension/tests/review.test.ts`

**Interfaces:**
- Consumes: `AskShortSense` from Task 3
- Produces:
  - `export const PROMPT_TIMEOUT_MS = 4000`
  - `export const MAX_GLOSS_CHARS = 40`
  - `export function acceptGloss(term: string, gloss: string | undefined): string | undefined`
  - `export async function askShortSense(input: { term: string; sentence: string; sourceLang: "en" | "ja"; targetLang: "en" | "ja" }): Promise<string | undefined>`

- [ ] **Step 1: Write the failing test**

`prompt.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { acceptGloss } from "../src/prompt.ts";

describe("acceptGloss", () => {
  it("accepts a short gloss", () => {
    expect(acceptGloss("leading", "主要な")).toBe("主要な");
  });

  it("rejects a sentence, the original term, and empty text", () => {
    expect(acceptGloss("leading", "これは主要なガイドです。")).toBeUndefined();
    expect(acceptGloss("leading", "leading")).toBeUndefined();
    expect(acceptGloss("leading", "")).toBeUndefined();
    expect(acceptGloss("leading", "あ".repeat(41))).toBeUndefined();
  });
});
```

`review.test.ts` に追加:

```ts
it("uses Prompt API only when the dictionary cannot decide", async () => {
  let called = 0;
  const result = await reviewTranslation(
    { text: "xyzzy", sourceLang: "en", targetLang: "ja", backend: "chrome-translator" },
    { text: "xyzzy", contextBefore: "The", contextAfter: "word appears here." },
    async () => {
      called += 1;
      return "なぞ";
    },
  );
  expect(called).toBe(1);
  expect(result.text).toBe("なぞ");
});

it("does not call Prompt API when the dictionary decides", async () => {
  let called = 0;
  await reviewTranslation(
    { text: "リーディング", sourceLang: "en", targetLang: "ja", backend: "chrome-translator" },
    { text: "leading", contextBefore: "a", contextAfter: "guide" },
    async () => {
      called += 1;
      return "主要な";
    },
  );
  expect(called).toBe(0);
});

it("keeps the first translation when Prompt API is missing", async () => {
  const result = await reviewTranslation(
    { text: "xyzzy", sourceLang: "en", targetLang: "ja", backend: "chrome-translator" },
    { text: "xyzzy", contextBefore: "The", contextAfter: "word appears here." },
  );
  expect(result.text).toBe("xyzzy");
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `mise exec node@22.24.0 -- npx vitest run packages/extension/tests/prompt.test.ts packages/extension/tests/review.test.ts`
Expected: FAIL。`acceptGloss` が無いか、Prompt API が呼ばれない

- [ ] **Step 3: Implement Prompt API fallback**

`acceptGloss` は、trim 後が空、原文と同じ、40文字超、`。` `！` `？` `.` 改行を含む、なら `undefined`。それ以外は trim した文字列。

`askShortSense` は `globalThis.LanguageModel` を使う。無い、`availability` が `unavailable`、`create` 失敗、4000ms 超過は `undefined`。聞く文は次で固定する。

`次の文の「${term}」を${targetLang === "ja" ? "日本語" : "英語"}で短く訳してください。訳だけを返してください。\n${sentence}`

`availability` と `create` には `{ expectedInputs: [{ type: "text", languages: ["en", "ja"] }], expectedOutputs: [{ type: "text", languages: ["en", "ja"] }] }` を渡す。モデル download 用の UI は作らない。

`reviewTranslation` は、辞書で決まらず `askShortSense` があるときだけ呼ぶ。省略時は `prompt.ts` の `askShortSense` を使う。採用できなければ初回訳。

- [ ] **Step 4: Run test to verify it passes**

Run: `mise exec node@22.24.0 -- npx vitest run packages/extension/tests/prompt.test.ts packages/extension/tests/review.test.ts`
Expected: PASS

---

### Task 5: 拡張の翻訳経路へつなぐ

**Files:**
- Modify: `packages/extension/src/protocol.ts`
- Modify: `packages/extension/src/content.ts`
- Modify: `packages/extension/src/background.ts`
- Modify: `packages/extension/tests/translator.test.ts`

**Interfaces:**
- Consumes: `reviewTranslation`, `TranslateRequest` の文脈フィールド
- Produces: content script が `type: "translate"` に `text`, `contextBefore`, `contextAfter` を渡す。background が初回訳のあと見直した結果を返す

- [ ] **Step 1: Write the failing test**

`translator.test.ts` に、辞書フォールバック後も見直しが走ることを足す。Translator が無い状態で `leading` を辞書だけで訳すと、現状は辞書に語が無いので原文のまま返りうる。Task 1 のあと辞書には `leading` があるので、初回は `defaultGloss` の `主要な` でもよい。ここでは「見直し後も短い訳が返り、backend が local-dictionary のまま」を固定する。

```ts
it("reviews a dictionary fallback translation for a single English word", async () => {
  const result = await translateText({
    text: "leading",
    contextBefore: "This is a",
    contextAfter: "guide to the topic.",
  });
  expect(result.backend).toBe("local-dictionary");
  expect(result.text).toBe("主要な");
});
```

既存の `translateText({ text: "comprehension" })` は、文脈なしでも落ちないこと。

- [ ] **Step 2: Run test to verify it fails**

Run: `mise exec node@22.24.0 -- npx vitest run packages/extension/tests/translator.test.ts`
Expected: FAIL。`translateText` が見直しをまだ通していない、または `leading` が `主要な` にならない

- [ ] **Step 3: Wire context through content, protocol, background, and `translateText`**

`protocol.ts` の translate payload を `{ text: string; contextBefore?: string; contextAfter?: string }` にする。

`content.ts` の `translateAndShow` は、翻訳の前に今と同じ方法で文脈を取る。

```ts
const index = pageText.toLowerCase().indexOf(text.toLowerCase());
const context =
  index >= 0
    ? surroundingContext(pageText, index, index + text.length)
    : { before: "", after: "" };
```

そのあと `translate` に `{ text, contextBefore: context.before, contextAfter: context.after }` を渡し、保存にも同じ `context` を使う。

`background.ts` の `case "translate"` は、今の `translateWithFallback(message.payload.text)` のあと、`reviewTranslation` に文脈つき request を渡す。offscreen への初回翻訳は語句だけでよい。

`translateText` も、初回訳のあと `reviewTranslation` を通す。既存テストが文脈なしで呼べるように、文脈は省略可のまま。

- [ ] **Step 4: Run the package checks**

Run: `mise exec node@22.24.0 -- npm test`
Expected: PASS

Run: `mise exec node@22.24.0 -- npm run build && mise exec node@22.24.0 -- npm run typecheck`
Expected: どちらも成功

---

### Task 6: 仕上げ確認

**Files:**
- Modify: なし。確認だけ

**Interfaces:**
- Consumes: Task 1〜5 の成果
- Produces: 仕様の成功条件を満たす作業ツリー

- [ ] **Step 1: Run the repo verification commands**

Run: `mise exec node@22.24.0 -- npm run build && mise exec node@22.24.0 -- npm run typecheck && mise exec node@22.24.0 -- npm test`
Expected: すべて成功

- [ ] **Step 2: Check the extension translation path against the spec list**

確認すること:

- `leading` / `leading guide` → `主要な`
- `resolutions` / `Health Resolutions` → 決意または目標
- `experts` / 初回 `専門` → `専門家`
- `comprehension` / 初回 `理解` → `理解` のまま
- 辞書で決まるときは Prompt API を呼ばない
- Prompt API が無いときは初回訳を残す
- 複数語の英語選択は、訳が原文と違えば見直さない
- 13文字以上の日本語選択は、訳が原文と違えば見直さない

実ページ確認は、サーバーと拡張を入れたあとに行う。このマシンではまだ `~/.tsumugi` が無い。UI 確認は、実装後に拡張を再読み込みして Wikipedia の英語記事で見る。保存ボタンが出ないこと、ページ全体が色分けされないことも見る。
