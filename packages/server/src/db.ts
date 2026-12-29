import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import {
  exportStudyPack,
  isArticlePage,
  alignLemma,
  dictionarySupports,
  type ArticleRecord,
  type LanguageCode,
  type StudyPack,
  type TranslationLog,
  type VocabEntry,
} from "@tsumugi/core";

export class TsumugiStore {
  private readonly db: DatabaseSync;

  constructor(dbPath: string) {
    if (dbPath !== ":memory:") {
      fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    }
    this.db = new DatabaseSync(dbPath);
    this.db.exec("PRAGMA foreign_keys = ON;");
    this.migrate();
  }

  close(): void {
    this.db.close();
  }

  private migrate(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS articles (
        id TEXT PRIMARY KEY,
        url TEXT NOT NULL UNIQUE,
        title TEXT NOT NULL,
        body TEXT NOT NULL,
        visited_at TEXT NOT NULL,
        dwell_ms INTEGER NOT NULL DEFAULT 0
      );

      CREATE TABLE IF NOT EXISTS translations (
        id TEXT PRIMARY KEY,
        url TEXT NOT NULL,
        source_text TEXT NOT NULL,
        translated_text TEXT NOT NULL,
        source_lang TEXT NOT NULL,
        target_lang TEXT NOT NULL,
        lemma TEXT NOT NULL,
        context_before TEXT NOT NULL,
        context_after TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS vocab (
        lemma TEXT PRIMARY KEY,
        encounter_count INTEGER NOT NULL DEFAULT 0,
        lookup_count INTEGER NOT NULL DEFAULT 0,
        last_seen_at TEXT NOT NULL,
        last_url TEXT NOT NULL,
        last_context TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_translations_created ON translations(created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_vocab_lookup ON vocab(lookup_count DESC);
    `);
  }

  saveArticle(input: {
    url: string;
    title: string;
    body: string;
    dwellMs?: number;
    visitedAt?: string;
  }): ArticleRecord {
    const visitedAt = input.visitedAt ?? new Date().toISOString();
    const dwellMs = input.dwellMs ?? 0;
    const existing = asRow<{ id: string; dwell_ms: number }>(
      this.db.prepare("SELECT id, dwell_ms FROM articles WHERE url = ?").get(input.url),
    );

    if (existing) {
      this.db
        .prepare(
          "UPDATE articles SET title = ?, body = ?, visited_at = ?, dwell_ms = ? WHERE id = ?",
        )
        .run(input.title, input.body, visitedAt, existing.dwell_ms + dwellMs, existing.id);
      return this.getArticleByUrl(input.url)!;
    }

    const id = crypto.randomUUID();
    this.db
      .prepare(
        "INSERT INTO articles (id, url, title, body, visited_at, dwell_ms) VALUES (?, ?, ?, ?, ?, ?)",
      )
      .run(id, input.url, input.title, input.body, visitedAt, dwellMs);
    return this.getArticleByUrl(input.url)!;
  }

  getArticleByUrl(url: string): ArticleRecord | undefined {
    const row = asRow<ArticleRow>(this.db.prepare("SELECT * FROM articles WHERE url = ?").get(url));
    return row ? mapArticle(row) : undefined;
  }

  listArticles(): ArticleRecord[] {
    const rows = asRows<ArticleRow>(this.db.prepare("SELECT * FROM articles ORDER BY visited_at DESC").all());
    return rows.map(mapArticle);
  }

  saveTranslation(input: {
    url: string;
    sourceText: string;
    translatedText: string;
    sourceLang: LanguageCode;
    targetLang: LanguageCode;
    contextBefore: string;
    contextAfter: string;
    createdAt?: string;
  }): TranslationLog {
    const createdAt = input.createdAt ?? new Date().toISOString();
    const lemma = alignLemma(input.sourceText);
    const id = crypto.randomUUID();
    this.db
      .prepare(
        `INSERT INTO translations (
          id, url, source_text, translated_text, source_lang, target_lang,
          lemma, context_before, context_after, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        id,
        input.url,
        input.sourceText,
        input.translatedText,
        input.sourceLang,
        input.targetLang,
        lemma,
        input.contextBefore,
        input.contextAfter,
        createdAt,
      );

    if (dictionarySupports(input.sourceLang)) {
      this.upsertVocab({
        lemma,
        url: input.url,
        context: [input.contextBefore, input.sourceText, input.contextAfter].filter(Boolean).join(" "),
        seenAt: createdAt,
        lookedUp: true,
      });
    }

    return this.getTranslation(id)!;
  }

  getTranslation(id: string): TranslationLog | undefined {
    const row = asRow<TranslationRow>(this.db.prepare("SELECT * FROM translations WHERE id = ?").get(id));
    return row ? mapTranslation(row) : undefined;
  }

  listTranslations(limit = 20): TranslationLog[] {
    const rows = this.db
      .prepare("SELECT * FROM translations ORDER BY created_at DESC LIMIT ?")
      .all(limit);
    return asRows<TranslationRow>(rows).map(mapTranslation);
  }

  listVocab(): VocabEntry[] {
    const rows = asRows<VocabRow>(this.db.prepare("SELECT * FROM vocab ORDER BY last_seen_at DESC").all());
    return rows.map(mapVocab);
  }

  recordEncounters(url: string, lemmas: string[], context: string, seenAt = new Date().toISOString()): void {
    for (const lemma of lemmas) {
      this.upsertVocab({ lemma, url, context, seenAt, lookedUp: false });
    }
  }

  exportPack(): StudyPack {
    const articles = this.listArticles().filter((article) => isArticlePage(article));
    return exportStudyPack(articles, this.listTranslations(10_000), new Date().toISOString(), this.listVocab());
  }

  private upsertVocab(input: {
    lemma: string;
    url: string;
    context: string;
    seenAt: string;
    lookedUp: boolean;
  }): void {
    const lemma = alignLemma(input.lemma);
    if (!lemma) return;
    const existing = asRow<VocabRow>(this.db.prepare("SELECT * FROM vocab WHERE lemma = ?").get(lemma));
    if (!existing) {
      this.db
        .prepare(
          `INSERT INTO vocab (lemma, encounter_count, lookup_count, last_seen_at, last_url, last_context)
           VALUES (?, 1, ?, ?, ?, ?)`,
        )
        .run(lemma, input.lookedUp ? 1 : 0, input.seenAt, input.url, input.context);
      return;
    }

    if (input.lookedUp) {
      this.db
        .prepare(
          `UPDATE vocab
           SET encounter_count = encounter_count + 1,
               lookup_count = lookup_count + 1,
               last_seen_at = ?,
               last_url = ?,
               last_context = ?
           WHERE lemma = ?`,
        )
        .run(input.seenAt, input.url, input.context, lemma);
      return;
    }

    this.db
      .prepare(
        `UPDATE vocab
         SET encounter_count = encounter_count + 1,
             last_seen_at = ?
         WHERE lemma = ?`,
      )
      .run(input.seenAt, lemma);
  }
}

interface ArticleRow {
  id: string;
  url: string;
  title: string;
  body: string;
  visited_at: string;
  dwell_ms: number;
}

interface TranslationRow {
  id: string;
  url: string;
  source_text: string;
  translated_text: string;
  source_lang: LanguageCode;
  target_lang: LanguageCode;
  lemma: string;
  context_before: string;
  context_after: string;
  created_at: string;
}

interface VocabRow {
  lemma: string;
  encounter_count: number;
  lookup_count: number;
  last_seen_at: string;
  last_url: string;
  last_context: string;
}

function asRow<T>(value: unknown): T | undefined {
  return value == null ? undefined : (value as T);
}

function asRows<T>(value: unknown): T[] {
  return value as T[];
}

function mapArticle(row: ArticleRow): ArticleRecord {
  return {
    id: row.id,
    url: row.url,
    title: row.title,
    body: row.body,
    visitedAt: row.visited_at,
    dwellMs: row.dwell_ms,
  };
}

function mapTranslation(row: TranslationRow): TranslationLog {
  return {
    id: row.id,
    url: row.url,
    sourceText: row.source_text,
    translatedText: row.translated_text,
    sourceLang: row.source_lang,
    targetLang: row.target_lang,
    lemma: row.lemma,
    contextBefore: row.context_before,
    contextAfter: row.context_after,
    createdAt: row.created_at,
  };
}

function mapVocab(row: VocabRow): VocabEntry {
  return {
    lemma: row.lemma,
    encounterCount: row.encounter_count,
    lookupCount: row.lookup_count,
    lastSeenAt: row.last_seen_at,
    lastUrl: row.last_url,
    lastContext: row.last_context,
  };
}
